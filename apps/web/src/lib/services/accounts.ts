import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { loadDemoInventory } from "@/lib/demo-inventory";
import { conflict } from "@/lib/errors";
import { assertCan } from "@/lib/services/guard";

export async function listCloudAccounts(ctx: AuthContext) {
  assertCan(ctx.role, "inventory:read");
  return prisma.cloudAccount.findMany({
    where: { organizationId: ctx.organizationId }, // tenant filter on EVERY query
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      displayName: true,
      provider: true,
      mode: true,
      externalAccountRef: true,
      createdAt: true,
      _count: { select: { resources: true } },
    },
  });
}

/** Creates the simulated "Demo Production" account with its synthetic resources. */
export async function createDemoAccount(ctx: AuthContext) {
  assertCan(ctx.role, "accounts:manage");

  const existing = await prisma.cloudAccount.findFirst({
    where: { organizationId: ctx.organizationId, mode: "SIMULATED" },
    select: { id: true },
  });
  if (existing) throw conflict("This organization already has a demo account.");

  const inventory = loadDemoInventory();
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const account = await tx.cloudAccount.create({
      data: {
        organizationId: ctx.organizationId,
        provider: "aws",
        displayName: "Demo Production",
        externalAccountRef: inventory.accountRef,
        mode: "SIMULATED",
      },
    });
    await tx.cloudResource.createMany({
      data: inventory.resources.map((r) => ({
        organizationId: ctx.organizationId,
        cloudAccountId: account.id,
        resourceType: r.type,
        resourceKey: r.key,
        region: r.region,
        configJson: r.config as Prisma.InputJsonValue,
        tagsJson: r.tags as Prisma.InputJsonValue,
        fingerprint: r.fingerprint,
        lastSeenAt: now,
      })),
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "cloud_account.created",
      targetType: "cloud_account",
      targetId: account.id,
      metadata: { mode: "SIMULATED", resources: inventory.resources.length },
    });
    return { id: account.id, displayName: account.displayName, mode: account.mode };
  });
}
