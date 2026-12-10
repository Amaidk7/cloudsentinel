"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import type { ActionState } from "@/lib/action-state";
import { addMember } from "@/lib/services/members";
import { resetSimulator } from "@/lib/services/remediation";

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

// ---- reset the demo cloud ----

export async function resetSimulatorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (formData.get("confirm") !== "on") return { error: "Tick the box to confirm." };
  try {
    const r = await resetSimulator(ctx);
    revalidatePath("/settings");
    return { ok: `Demo cloud reset. ${r.removed} simulated fix${r.removed === 1 ? "" : "es"} removed.` };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}
