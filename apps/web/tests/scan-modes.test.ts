import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { startScanSchema } from "@/lib/validation/schemas";

const enqueue = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/queue", () => ({ enqueueScan: enqueue }));

describe("scan input schema", () => {
  it("accepts FULL and INCREMENTAL only", () => {
    expect(startScanSchema.parse({}).scanMode).toBe("FULL");
    expect(startScanSchema.parse({ scanMode: "INCREMENTAL" }).scanMode).toBe("INCREMENTAL");
    expect(() => startScanSchema.parse({ scanMode: "TURBO" })).toThrow();
    expect(() => startScanSchema.parse({ region: "mars-1" })).toThrow();
  });
});

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)("scan modes and failure handling (database)", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let scans: typeof import("@/lib/services/scans");
  let rate: typeof import("@/lib/rate-limit");
  let ctx: AuthContext, accountId = "";

  beforeAll(async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");
    ({ prisma } = await import("@/lib/db"));
    scans = await import("@/lib/services/scans");
    rate = await import("@/lib/rate-limit");

    await prisma.$executeRawUnsafe(
      `TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
       scan_jobs, cloud_resources, cloud_accounts, security_rules, memberships, users, organizations
       RESTART IDENTITY CASCADE`,
    );
    const org = await prisma.organization.create({ data: { name: "ModesOrg" } });
    const user = await prisma.user.create({ data: { email: "o@modes.co", name: "Owner" } });
    const acc = await prisma.cloudAccount.create({
      data: { organizationId: org.id, displayName: "Acc", externalAccountRef: "ref-modes", mode: "SIMULATED" },
    });
    accountId = acc.id;
    ctx = { userId: user.id, organizationId: org.id, role: "OWNER" };
  });

  beforeEach(async () => {
    rate.resetRateLimits();
    enqueue.mockClear();
    await prisma.scanJob.deleteMany({});
  });

  afterAll(async () => { await prisma?.$disconnect(); });

  const finishedScan = (mode: string, status: "SUCCEEDED" | "PARTIAL" | "FAILED", ageMs: number) =>
    prisma.scanJob.create({
      data: {
        organizationId: ctx.organizationId, cloudAccountId: accountId, scanMode: mode, status,
        finishedAt: new Date(Date.now() - ageMs),
      },
    });

  it("a quick scan without a baseline becomes a FULL scan", async () => {
    const r = await scans.startScan(ctx, accountId, { scanMode: "INCREMENTAL" });
    expect(r.scanMode).toBe("FULL");
    expect(r.upgraded).toBe(true);
    expect((await prisma.scanJob.findUniqueOrThrow({ where: { id: r.scanId } })).scanMode).toBe("FULL");
  });

  it("a quick scan stays quick after a recent successful FULL scan", async () => {
    await finishedScan("FULL", "SUCCEEDED", 60_000);
    const r = await scans.startScan(ctx, accountId, { scanMode: "INCREMENTAL" });
    expect(r.scanMode).toBe("INCREMENTAL");
    expect(r.upgraded).toBe(false);
  });

  it("an old, partial or failed baseline does not count", async () => {
    await finishedScan("FULL", "SUCCEEDED", scans.FULL_SCAN_MAX_AGE_MS + 3_600_000); // too old
    await finishedScan("FULL", "PARTIAL", 1000);
    await finishedScan("FULL", "FAILED", 1000);
    await finishedScan("INCREMENTAL", "SUCCEEDED", 1000); // only FULL scans are baselines
    expect((await scans.startScan(ctx, accountId, { scanMode: "INCREMENTAL" })).upgraded).toBe(true);
  });

  it("if Redis is down the scan is still saved as QUEUED (the worker re-queues it later)", async () => {
    enqueue.mockResolvedValueOnce(false);
    const r = await scans.startScan(ctx, accountId, {});
    expect(r.status).toBe("QUEUED");
    const row = await prisma.scanJob.findUniqueOrThrow({ where: { id: r.scanId } });
    expect(row.status).toBe("QUEUED");
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it("the audit entry records requested and actual mode", async () => {
    await scans.startScan(ctx, accountId, { scanMode: "INCREMENTAL" });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "scan.started" }, orderBy: { createdAt: "desc" } });
    expect(audit.metadataJson).toMatchObject({ requestedMode: "INCREMENTAL", scanMode: "FULL" });
  });
});
