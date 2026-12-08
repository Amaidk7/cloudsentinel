import { prisma } from "./db";

/**
 * TEMPORARY (Stage 3 only): there is no login yet, so we use the first organization.
 * Stage 4 replaces this with the organization from the authenticated session + membership.
 * Never ship this to real users: it would show one tenant's data to everyone.
 */
export async function getDemoOrganizationId(): Promise<string | null> {
  const org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
  return org?.id ?? null;
}
