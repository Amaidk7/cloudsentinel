import { z } from "zod";
import { prisma } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/context";
import { redactMetadata } from "@/lib/redact";
import { assertCan } from "@/lib/services/guard";
import { paginationSchema } from "@/lib/validation/schemas";

const auditQuerySchema = paginationSchema.extend({
  action: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().regex(/^[a-z_]+\.[a-z_]+$/, "Unknown action").max(60).optional(),
  ),
});

export async function listAuditLogs(ctx: AuthContext, query: unknown) {
  assertCan(ctx.role, "audit:read");
  const q = auditQuerySchema.parse(query);
  const where = { organizationId: ctx.organizationId, ...(q.action ? { action: q.action } : {}) };

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: { actor: { select: { name: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      action: r.action,
      actor: r.actor?.name ?? null, // null = CloudSentinel itself (scans)
      targetType: r.targetType,
      targetId: r.targetId,
      metadata: redactMetadata(r.metadataJson), // defence in depth
      createdAt: r.createdAt,
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    action: q.action ?? "",
  };
}

export async function listAuditActions(ctx: AuthContext) {
  assertCan(ctx.role, "audit:read");
  const rows = await prisma.auditLog.findMany({
    where: { organizationId: ctx.organizationId },
    distinct: ["action"],
    select: { action: true },
    orderBy: { action: "asc" },
  });
  return rows.map((r) => r.action);
}
