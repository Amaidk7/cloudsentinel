"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema, signupSchema } from "@/lib/validation/schemas";

export type FormState = { error?: string };

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "Enter a valid email and password." };
  try {
    await signIn("credentials", { ...parsed.data, redirectTo: "/dashboard" });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Email or password is incorrect, or too many attempts. Try again later." };
    throw e; // the success redirect is thrown too and must pass through
  }
  return {};
}

export async function signupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse({
    name: formData.get("name"),
    orgName: formData.get("orgName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].join(", ");
    return { error: `Please check: ${fields}. The password needs at least 10 characters.` };
  }
  const { name, orgName, email, password } = parsed.data;
  if (!rateLimit(`signup:${email}`, 5, 60 * 60_000)) {
    return { error: "Too many attempts. Please try again later." };
  }

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    return { error: "An account with this email already exists." };
  }

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email, name, passwordHash } });
    const org = await tx.organization.create({ data: { name: orgName } });
    await tx.membership.create({ data: { organizationId: org.id, userId: user.id, role: "OWNER" } });
    await writeAudit(tx, {
      organizationId: org.id,
      actorId: user.id,
      action: "organization.created",
      targetType: "organization",
      targetId: org.id,
      metadata: { name: orgName },
    });
  });

  try {
    await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Account created. Please sign in." };
    throw e;
  }
  return {};
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}
