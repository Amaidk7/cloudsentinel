import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { canTransition, WORKABLE } from "@/lib/finding-lifecycle";
import { STATUS_LABEL, type FindingStatus } from "@/lib/finding-types";
import { can } from "@/lib/permissions";
import { assertCan } from "@/lib/services/guard";
import { findingScope } from "@/lib/services/findings";
import { assignSchema, commentSchema, paginationSchema, statusChangeSchema } from "@/lib/validation/schemas";

/** Load a finding the caller may see. Another organization's id gives the same 404 as a missing id. */
async function loadFinding(ctx: AuthContext, id: string) {
  const f = await prisma.finding.findFirst({
    where: { AND: [findingScope(ctx), { id }] },
    select: {
      id: true, status: true, cloudAccountId: true, ruleKey: true,
      resource: { select: { resourceKey: true } },
      cloudAccount: { select: { mode: true } },
    },
  });
  if (!f) throw notFound("Finding not found.");
  return { ...f, status: f.status as FindingStatus };
}

async function actorName(userId: string): Promise<string> {
  return (await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name ?? "Someone";
}

const day = (d: Date) => d.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
export async function changeStatus(ctx: AuthContext, findingId: string, input: unknown) {
  const data = statusChangeSchema.parse(input);

  if (data.to === "ACCEPTED_RISK" || data.to === "OPEN") assertCan(ctx.role, "findings:accept_risk");
  else if (!can(ctx.role, "findings:triage") && !can(ctx.role, "findings:remediate")) throw forbidden();

  const f = await loadFinding(ctx, findingId);
  if (!canTransition(f.status, data.to)) {
    throw conflict(`A finding that is "${STATUS_LABEL[f.status]}" cannot be moved to "${STATUS_LABEL[data.to]}". Fixes are confirmed by a re-scan.`);
  }

  const name = await actorName(ctx.userId);
  const note =
    data.to === "ACCEPTED_RISK"
      ? `Risk accepted by ${name}: ${data.reason}${data.until ? ` (until ${day(data.until)})` : ""}`
      : data.to === "OPEN"
        ? `Risk acceptance withdrawn by ${name}.`
        : (data.reason ?? null);

  await prisma.$transaction(async (tx) => {
    // Conditional update: if someone changed the status meanwhile, we write nothing.
    const res = await tx.finding.updateMany({
      where: { id: f.id, organizationId: ctx.organizationId, status: f.status },
      data: {
        status: data.to,
        acceptedUntil: data.to === "ACCEPTED_RISK" ? (data.until ?? null) : null,
      },
    });
    if (res.count !== 1) throw conflict("Someone just changed this finding. Refresh and try again.");
    await tx.findingHistory.create({
      data: { findingId: f.id, fromStatus: f.status, toStatus: data.to, actorId: ctx.userId, note },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId, actorId: ctx.userId, action: "finding.status_changed",
      targetType: "finding", targetId: f.id,
      metadata: { from: f.status, to: data.to, until: data.until ? day(data.until) : null },
    });
  });
  return { id: f.id, status: data.to };
}

// ---------------------------------------------------------------------------
export async function assignFinding(ctx: AuthContext, findingId: string, input: unknown) {
  assertCan(ctx.role, "findings:triage");
  const data = assignSchema.parse(input);
  const f = await loadFinding(ctx, findingId);

  const member = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId: ctx.organizationId, userId: data.assigneeId } },
    include: { user: { select: { name: true } } },
  });
  if (!member) throw invalid("That person is not a member of this organization.");

  await prisma.$transaction(async (tx) => {
    await tx.remediationTask.upsert({
      where: { findingId: f.id },
      update: { assigneeId: data.assigneeId, dueAt: data.dueAt ?? null },
      create: { organizationId: ctx.organizationId, findingId: f.id, assigneeId: data.assigneeId, dueAt: data.dueAt ?? null },
    });
    await tx.findingHistory.create({
      data: {
        findingId: f.id, fromStatus: f.status, toStatus: f.status, actorId: ctx.userId,
        note: `Assigned to ${member.user.name}${data.dueAt ? `, due ${day(data.dueAt)}` : ""}.`,
      },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId, actorId: ctx.userId, action: "finding.assigned",
      targetType: "finding", targetId: f.id,
      metadata: { assigneeId: data.assigneeId, dueAt: data.dueAt ? day(data.dueAt) : null },
    });
  });
  return { id: f.id, assignee: member.user.name };
}

// ---------------------------------------------------------------------------
/** "I applied the fix." The finding is NOT resolved: only a passing re-scan does that. */
export async function markFixed(ctx: AuthContext, findingId: string) {
  assertCan(ctx.role, "findings:remediate");
  const f = await loadFinding(ctx, findingId);
  if (!WORKABLE.includes(f.status)) throw conflict("This finding is already resolved or accepted as a risk.");
  const name = await actorName(ctx.userId);

  await prisma.$transaction(async (tx) => {
    if (f.status !== "IN_PROGRESS") {
      const res = await tx.finding.updateMany({
        where: { id: f.id, organizationId: ctx.organizationId, status: f.status },
        data: { status: "IN_PROGRESS" },
      });
      if (res.count !== 1) throw conflict("Someone just changed this finding. Refresh and try again.");
    }
    await tx.remediationTask.upsert({
      where: { findingId: f.id },
      update: { status: "DONE" },
      create: { organizationId: ctx.organizationId, findingId: f.id, assigneeId: ctx.userId, status: "DONE" },
    });
    await tx.findingHistory.create({
      data: {
        findingId: f.id, fromStatus: f.status, toStatus: "IN_PROGRESS", actorId: ctx.userId,
        note: `${name} marked the fix as done. Waiting for a re-scan to verify it.`,
      },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId, actorId: ctx.userId, action: "finding.fix_submitted",
      targetType: "finding", targetId: f.id, metadata: { from: f.status },
    });
  });
  return { id: f.id, status: "IN_PROGRESS" as const };
}

// ---------------------------------------------------------------------------
export async function addComment(ctx: AuthContext, findingId: string, input: unknown) {
  assertCan(ctx.role, "findings:comment");
  const data = commentSchema.parse(input);
  const f = await loadFinding(ctx, findingId);
  return prisma.$transaction(async (tx) => {
    const c = await tx.comment.create({
      data: { organizationId: ctx.organizationId, findingId: f.id, authorId: ctx.userId, body: data.body },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId, actorId: ctx.userId, action: "finding.commented",
      targetType: "finding", targetId: f.id, metadata: { commentId: c.id },
    });
    return { id: c.id };
  });
}

// ---------------------------------------------------------------------------
export async function listAssignees(ctx: AuthContext) {
  assertCan(ctx.role, "findings:triage");
  const rows = await prisma.membership.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true } } },
  });
  return rows.map((m) => ({ id: m.user.id, name: m.user.name, role: m.role }));
}

export async function listTasks(ctx: AuthContext, query: unknown) {
  const seeAll = can(ctx.role, "findings:read");
  if (!seeAll && !can(ctx.role, "findings:read_assigned")) throw forbidden();
  const { page, pageSize } = paginationSchema.parse(query);
  const where: Prisma.RemediationTaskWhereInput = {
    organizationId: ctx.organizationId,
    ...(seeAll ? {} : { assigneeId: ctx.userId }),
  };
  const [rows, total] = await Promise.all([
    prisma.remediationTask.findMany({
      where,
      orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        assignee: { select: { name: true } },
        finding: {
          select: {
            id: true, title: true, severity: true, status: true, cloudAccountId: true,
            resource: { select: { resourceKey: true } },
          },
        },
      },
    }),
    prisma.remediationTask.count({ where }),
  ]);
  return {
    items: rows.map((t) => ({
      id: t.id,
      status: t.status,
      dueAt: t.dueAt,
      assigneeName: t.assignee?.name ?? null,
      finding: {
        id: t.finding.id, title: t.finding.title, severity: t.finding.severity, status: t.finding.status,
        accountId: t.finding.cloudAccountId, resourceKey: t.finding.resource.resourceKey,
      },
    })),
    page, pageSize, total,
  };
}

// ---------------------------------------------------------------------------
// Demo only: pretend the fix was applied in the simulated cloud.
export async function simulateFix(ctx: AuthContext, findingId: string) {
  assertCan(ctx.role, "findings:remediate");
  const f = await loadFinding(ctx, findingId);
  if (f.cloudAccount.mode !== "SIMULATED") throw invalid("Only simulated accounts can use simulated fixes.");
  if (!WORKABLE.includes(f.status)) throw conflict("This finding is already resolved or accepted as a risk.");

  await prisma.$transaction(async (tx) => {
    await tx.simulatorFix.upsert({
      where: { cloudAccountId_ruleKey_resourceKey: { cloudAccountId: f.cloudAccountId, ruleKey: f.ruleKey, resourceKey: f.resource.resourceKey } },
      update: { appliedById: ctx.userId },
      create: {
        organizationId: ctx.organizationId, cloudAccountId: f.cloudAccountId, ruleKey: f.ruleKey,
        resourceKey: f.resource.resourceKey, appliedById: ctx.userId,
      },
    });
    await tx.findingHistory.create({
      data: {
        findingId: f.id, fromStatus: f.status, toStatus: f.status, actorId: ctx.userId,
        note: "Fix applied in the demo cloud (simulation). Run a scan to verify it.",
      },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId, actorId: ctx.userId, action: "simulator.fix_applied",
      targetType: "finding", targetId: f.id, metadata: { ruleKey: f.ruleKey, resourceKey: f.resource.resourceKey },
    });
  });
  return { id: f.id };
}

export async function resetSimulator(ctx: AuthContext) {
  assertCan(ctx.role, "accounts:manage");
  return prisma.$transaction(async (tx) => {
    const res = await tx.simulatorFix.deleteMany({ where: { organizationId: ctx.organizationId } });
    await writeAudit(tx, {
      organizationId: ctx.organizationId, actorId: ctx.userId, action: "simulator.reset",
      targetType: "organization", targetId: ctx.organizationId, metadata: { removedFixes: res.count },
    });
    return { removed: res.count };
  });
}
