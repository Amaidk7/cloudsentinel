import type { Prisma } from "@/generated/prisma/client";
import { redactMetadata } from "./redact";

interface AuditEntry {
  organizationId: string;
  actorId: string | null;
  action: string; // e.g. "member.added"
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}

/** Call inside the same transaction as the change it records. */
export async function writeAudit(db: Pick<Prisma.TransactionClient, "auditLog">, e: AuditEntry) {
  await db.auditLog.create({
    data: {
      organizationId: e.organizationId,
      actorId: e.actorId,
      action: e.action,
      targetType: e.targetType,
      targetId: e.targetId,
      metadataJson: redactMetadata(e.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}
