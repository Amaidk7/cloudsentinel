"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { addMember } from "@/lib/services/members";

export type MemberFormState = { error?: string; ok?: string };

export async function addMemberAction(_prev: MemberFormState, formData: FormData): Promise<MemberFormState> {
  const ctx = await requireContext();
  try {
    const member = await addMember(ctx, {
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role"),
    });
    revalidatePath("/settings");
    return { ok: `${member.email} was added as ${member.role.toLowerCase()}.` };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    if (e instanceof ZodError) return { error: "Check the fields. The password needs at least 10 characters." };
    throw e;
  }
}
