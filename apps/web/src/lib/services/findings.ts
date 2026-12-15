import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/context";
import { forbidden, notFound } from "@/lib/errors";
import { ACTIVE_STATUSES, OPEN_STATUSES, SEVERITIES } from "@/lib/finding-types";
import { can } from "@/lib/permissions";
import { redactMetadata } from "@/lib/redact";
import { assertCan } from "@/lib/services/guard";
import { findingsQuerySchema } from "@/lib/validation/schemas";

/**
 * Which findings may this person see?  ALWAYS limited to their organization.
 * Roles with findings:read see all; developers see only findings assigned to them.
 */
export function findingScope(ctx: AuthContext): Prisma.FindingWhereInput {
  if (can(ctx.role, "findings:read")) return { organizationId: ctx.organizationId };
  if (can(ctx.role, "findings:read_assigned")) {
    return { organizationId: ctx.organizationId, tasks: { some: { assigneeId: ctx.userId } } };
  }
  throw forbidden();
}

export async function listFindings(ctx: AuthContext, query: unknown) {
  const base = findingScope(ctx);
  const f = findingsQuerySchema.parse(query);

  const and: Prisma.FindingWhereInput[] = [base];
  if (f.severity) and.push({ severity: f.severity });
  if (f.status === "ACTIVE") and.push({ status: { in: [...ACTIVE_STATUSES] } });
  else if (f.status !== "ALL") and.push({ status: f.status });
  if (f.rule) and.push({ ruleKey: f.rule });
  if (f.q) {
    and.push({
      OR: [
        { title: { contains: f.q, mode: "insensitive" } },
        { ruleKey: { contains: f.q, mode: "insensitive" } },
        { resource: { resourceKey: { contains: f.q, mode: "insensitive" } } },
      ],
    });
  }
  const where: Prisma.FindingWhereInput = { AND: and };

  const [rows, total] = await Promise.all([
    prisma.finding.findMany({
      where,
      orderBy: [{ severity: "desc" }, { lastSeenAt: "desc" }], // enum order: CRITICAL first
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: { resource: { select: { resourceType: true, resourceKey: true } } },
    }),
    prisma.finding.count({ where }),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      ruleKey: r.ruleKey,
      title: r.title,
      severity: r.severity,
      status: r.status,
      resource: { type: r.resource.resourceType, key: r.resource.resourceKey },
      firstSeenAt: r.firstSeenAt,
      lastSeenAt: r.lastSeenAt,
      recurrenceCount: r.recurrenceCount,
    })),
    page: f.page,
    pageSize: f.pageSize,
    total,
    filters: { severity: f.severity ?? "", status: f.status, q: f.q ?? "", rule: f.rule ?? "" },
  };
}

export async function getFinding(ctx: AuthContext, id: string) {
  const base = findingScope(ctx);
  // Both the id AND the caller's scope. Another organization's id gives a plain 404.
  const f = await prisma.finding.findFirst({
    where: { AND: [base, { id }] },
    include: {
      resource: { select: { resourceType: true, resourceKey: true, region: true } },
      cloudAccount: { select: { id: true, displayName: true, mode: true } },
      history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { name: true } } } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
      tasks: { take: 1, include: { assignee: { select: { id: true, name: true } } } },
    },
  });
  if (!f) throw notFound("Finding not found.");
  const task = f.tasks[0] ?? null;
  return {
    id: f.id,
    ruleKey: f.ruleKey,
    ruleVersion: f.ruleVersion,
    title: f.title,
    severity: f.severity,
    status: f.status,
    remediation: f.remediation,
    evidence: redactMetadata(f.evidenceJson), // defence in depth: never return secrets
    resource: { type: f.resource.resourceType, key: f.resource.resourceKey, region: f.resource.region },
    accountName: f.cloudAccount.displayName,
    accountId: f.cloudAccount.id,
    accountMode: f.cloudAccount.mode,
    acceptedUntil: f.acceptedUntil,
    task: task && {
      status: task.status,
      dueAt: task.dueAt,
      assigneeId: task.assignee?.id ?? null,
      assigneeName: task.assignee?.name ?? null,
    },
    comments: f.comments.map((c) => ({ id: c.id, body: c.body, by: c.author.name, at: c.createdAt })),
    firstSeenAt: f.firstSeenAt,
    lastSeenAt: f.lastSeenAt,
    resolvedAt: f.resolvedAt,
    recurrenceCount: f.recurrenceCount,
    history: f.history.map((h) => ({
      id: h.id,
      from: h.fromStatus,
      to: h.toStatus,
      by: h.actor?.name ?? "CloudSentinel scan",
      note: h.note,
      at: h.createdAt,
    })),
  };
}

export async function getDashboardSummary(ctx: AuthContext) {
  assertCan(ctx.role, "dashboard:read");
  const base = findingScope(ctx);
  const seeInventory = can(ctx.role, "inventory:read");

  const [grouped, accepted, resolved, topRisks, resources, recentScans] = await Promise.all([
    prisma.finding.groupBy({
      by: ["severity"],
      where: { AND: [base, { status: { in: [...OPEN_STATUSES] } }] },
      _count: { _all: true },
    }),
    prisma.finding.count({ where: { AND: [base, { status: "ACCEPTED_RISK" }] } }),
    prisma.finding.count({ where: { AND: [base, { status: "RESOLVED" }] } }),
    prisma.finding.findMany({
      where: { AND: [base, { status: { in: [...OPEN_STATUSES] } }, { severity: "CRITICAL" }] },
      orderBy: { lastSeenAt: "desc" },
      take: 4,
      include: { resource: { select: { resourceKey: true } } },
    }),
    seeInventory ? prisma.cloudResource.count({ where: { organizationId: ctx.organizationId, missingSince: null } }) : Promise.resolve(null),
    seeInventory
      ? prisma.scanJob.findMany({
          where: { organizationId: ctx.organizationId },
          orderBy: { createdAt: "desc" },
          take: 4,
          select: { id: true, status: true, resourcesSeen: true, createdAt: true, finishedAt: true },
        })
      : Promise.resolve([]),
  ]);

  return {
    counts: SEVERITIES.map((severity) => ({
      severity,
      count: grouped.find((g) => g.severity === severity)?._count._all ?? 0,
    })),
    acceptedRisks: accepted,
    resolved,
    resources,
    recentScans,
    topRisks: topRisks.map((f) => ({ id: f.id, title: f.title, severity: f.severity, resourceKey: f.resource.resourceKey })),
  };
}
