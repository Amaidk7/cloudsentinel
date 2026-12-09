import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { unauthorized } from "@/lib/errors";
import { can, type Permission, type Role } from "@/lib/permissions";

/** Who is acting, in which organization, with which role. Built ONLY on the server. */
export interface AuthContext {
  userId: string;
  organizationId: string;
  role: Role;
}

/**
 * 1. verify the session  2. look up the membership in the DATABASE.
 * Nothing the browser sends (ids, org, role) is trusted. A role change or removal
 * takes effect on the very next request, even if the user's cookie is still valid.
 */
export async function getContext(): Promise<AuthContext | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const membership = await prisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) return null;
  return { userId, organizationId: membership.organizationId, role: membership.role };
}

/** For API routes and server actions: throws a 401 AppError. */
export async function requireContext(): Promise<AuthContext> {
  const ctx = await getContext();
  if (!ctx) throw unauthorized();
  return ctx;
}

/** For pages: redirects to /login or /forbidden. Call it OUTSIDE try/catch. */
export async function requirePageContext(permission?: Permission): Promise<AuthContext> {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (permission && !can(ctx.role, permission)) redirect("/forbidden");
  return ctx;
}
