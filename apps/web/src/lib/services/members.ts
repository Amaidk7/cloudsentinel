import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { hashPassword } from "@/lib/auth/password";
import { conflict, forbidden } from "@/lib/errors";
import { canAssignRole } from "@/lib/permissions";
import { assertCan } from "@/lib/services/guard";
import { addMemberSchema } from "@/lib/validation/schemas";

export async function listMembers(ctx: AuthContext) {
  assertCan(ctx.role, "members:manage");
  const rows = await prisma.membership.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  return rows.map((m) => ({ id: m.id, role: m.role, name: m.user.name, email: m.user.email }));
}

/** "Simulated invite": an admin creates the account and sets an initial password. */
export async function addMember(ctx: AuthContext, input: unknown) {
  assertCan(ctx.role, "members:manage");
  const data = addMemberSchema.parse(input);
  if (!canAssignRole(ctx.role, data.role)) throw forbidden("You cannot assign that role.");

  const taken = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } });
  if (taken) throw conflict("That email is already registered.");

  const passwordHash = await hashPassword(data.password);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email: data.email, name: data.name, passwordHash } });
    await tx.membership.create({
      data: { organizationId: ctx.organizationId, userId: user.id, role: data.role },
    });
    await writeAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "member.added",
      targetType: "user",
      targetId: user.id,
      metadata: { email: data.email, role: data.role }, // never the password
    });
    return { id: user.id, email: user.email, name: user.name, role: data.role };
  });
}
