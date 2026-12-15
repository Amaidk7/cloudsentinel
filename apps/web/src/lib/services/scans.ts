import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { conflict, invalid, notFound, tooMany } from "@/lib/errors";
import { enqueueScan } from "@/lib/queue";
import { rateLimit } from "@/lib/rate-limit";
import { assertCan } from "@/lib/services/guard";
import { paginationSchema, startScanSchema } from "@/lib/validation/schemas";

const ACTIVE = ["QUEUED", "RUNNING"] as const;
/** A quick (incremental) scan is only trusted if a complete FULL scan succeeded recently. */
export const FULL_SCAN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function startScan(ctx: AuthContext, accountId: string, input: unknown) {
  assertCan(ctx.role, "scans:run");
  if (!rateLimit(`scan:${ctx.userId}`, 10, 60_000)) throw tooMany("You are starting scans too quickly.");
  const data = startScanSchema.parse(input);

  const account = await prisma.cloudAccount.findFirst({
    where: { id: accountId, organizationId: ctx.organizationId },
    select: { id: true, mode: true },
  });
  if (!account) throw notFound("Cloud account not found.");
  if (account.mode !== "SIMULATED") throw invalid("Only simulated accounts can be scanned in this version.");

  // Periodic full reconciliation: a quick scan needs a recent successful FULL scan as its baseline.
  let mode: "FULL" | "INCREMENTAL" = data.scanMode;
  let upgraded = false;
  if (mode === "INCREMENTAL") {
    const baseline = await prisma.scanJob.findFirst({
      where: {
        cloudAccountId: account.id, scanMode: "FULL", status: "SUCCEEDED",
        finishedAt: { gte: new Date(Date.now() - FULL_SCAN_MAX_AGE_MS) },
      },
      select: { id: true },
    });
    if (!baseline) { mode = "FULL"; upgraded = true; }
  }

  const scan = await prisma.$transaction(async (tx) => {
    // Serialize concurrent requests for the same account so two clicks cannot both pass the check.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${account.id}))`;
    const active = await tx.scanJob.findFirst({
      where: { cloudAccountId: account.id, status: { in: [...ACTIVE] } },
      select: { id: true },
    });
    if (active) throw conflict("A scan is already queued or running for this account.");

    const created = await tx.scanJob.create({
      data: {
        organizationId: ctx.organizationId,
        cloudAccountId: account.id,
        scanMode: mode,
        region: data.region,
        requestedById: ctx.userId,
      },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "scan.started",
      targetType: "scan_job",
      targetId: created.id,
      metadata: { requestedMode: data.scanMode, scanMode: mode, region: data.region },
    });
    return created;
  });

  // After the transaction is committed, so the worker can always find the row.
  await enqueueScan(scan.id);
  return { scanId: scan.id, status: scan.status, scanMode: mode, upgraded };
}

export async function getScan(ctx: AuthContext, scanId: string) {
  assertCan(ctx.role, "inventory:read");
  const scan = await prisma.scanJob.findFirst({
    where: { id: scanId, organizationId: ctx.organizationId },
    include: {
      cloudAccount: { select: { displayName: true } },
      events: { orderBy: { createdAt: "asc" }, take: 50 },
    },
  });
  if (!scan) throw notFound("Scan not found.");
  return {
    id: scan.id,
    status: scan.status,
    progress: scan.progress,
    region: scan.region,
    scanMode: scan.scanMode,
    attempts: scan.attempts,
    accountName: scan.cloudAccount.displayName,
    resourcesSeen: scan.resourcesSeen,
    errorSummary: scan.errorSummary,
    cancelRequested: scan.cancelRequested,
    createdAt: scan.createdAt,
    startedAt: scan.startedAt,
    finishedAt: scan.finishedAt,
    events: scan.events.map((e) => ({ key: e.eventKey, payload: e.payloadJson, at: e.createdAt })),
  };
}

export async function listScans(ctx: AuthContext, query: unknown) {
  assertCan(ctx.role, "inventory:read");
  const { page, pageSize } = paginationSchema.parse(query);
  const where = { organizationId: ctx.organizationId };
  const [rows, total] = await Promise.all([
    prisma.scanJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { cloudAccount: { select: { displayName: true } } },
    }),
    prisma.scanJob.count({ where }),
  ]);
  return {
    items: rows.map((s) => ({
      id: s.id, status: s.status, progress: s.progress, scanMode: s.scanMode, accountName: s.cloudAccount.displayName,
      resourcesSeen: s.resourcesSeen, createdAt: s.createdAt, finishedAt: s.finishedAt,
    })),
    page, pageSize, total,
  };
}

export async function cancelScan(ctx: AuthContext, scanId: string) {
  assertCan(ctx.role, "scans:run");
  const scan = await prisma.scanJob.findFirst({
    where: { id: scanId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!scan) throw notFound("Scan not found.");

  // Conditional updates so a scan that just finished is never overwritten.
  const queued = await prisma.scanJob.updateMany({
    where: { id: scan.id, organizationId: ctx.organizationId, status: "QUEUED" },
    data: { status: "CANCELLED", finishedAt: new Date() },
  });
  let result: "CANCELLED" | "CANCEL_REQUESTED" = "CANCELLED";
  if (queued.count === 0) {
    const running = await prisma.scanJob.updateMany({
      where: { id: scan.id, organizationId: ctx.organizationId, status: "RUNNING" },
      data: { cancelRequested: true },
    });
    if (running.count === 0) throw conflict("This scan has already finished.");
    result = "CANCEL_REQUESTED";
  }

  await writeAudit(prisma, {
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "scan.cancel_requested",
    targetType: "scan_job",
    targetId: scan.id,
    metadata: { result },
  });
  return { scanId: scan.id, result };
}
