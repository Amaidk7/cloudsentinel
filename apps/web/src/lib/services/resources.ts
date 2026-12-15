import { prisma } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/context";
import { notFound } from "@/lib/errors";
import { assertCan } from "@/lib/services/guard";
import { paginationSchema } from "@/lib/validation/schemas";

export async function listResources(ctx: AuthContext, accountId: string, query: unknown) {
  assertCan(ctx.role, "inventory:read");
  const { page, pageSize } = paginationSchema.parse(query);

  // Look the account up with BOTH its id and the caller's organization.
  // Another tenant's id gives exactly the same 404 as an id that does not exist.
  const account = await prisma.cloudAccount.findFirst({
    where: { id: accountId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!account) throw notFound("Cloud account not found.");

  const where = { organizationId: ctx.organizationId, cloudAccountId: account.id };
  const [rows, total] = await Promise.all([
    prisma.cloudResource.findMany({
      where,
      orderBy: [{ resourceType: "asc" }, { resourceKey: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, resourceType: true, resourceKey: true, region: true, tagsJson: true, lastSeenAt: true, missingSince: true,
      },
    }),
    prisma.cloudResource.count({ where }),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      type: r.resourceType,
      key: r.resourceKey,
      region: r.region,
      tags: r.tagsJson,
      lastSeenAt: r.lastSeenAt,
      missing: r.missingSince !== null,
    })),
    page,
    pageSize,
    total,
  };
}
