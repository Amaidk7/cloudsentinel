import { prisma } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/context";
import { notFound } from "@/lib/errors";

export async function getCurrentOrganization(ctx: AuthContext) {
  const org = await prisma.organization.findFirst({ where: { id: ctx.organizationId } });
  if (!org) throw notFound("Organization not found.");
  return { id: org.id, name: org.name, role: ctx.role };
}
