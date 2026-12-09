"use server";

import { revalidatePath } from "next/cache";
import { requireContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { createDemoAccount } from "@/lib/services/accounts";

export async function createDemoAccountAction() {
  const ctx = await requireContext();
  try {
    await createDemoAccount(ctx);
  } catch (e) {
    if (!(e instanceof AppError)) throw e; // permission/conflict: the page already hides the button
  }
  revalidatePath("/cloud-accounts");
}
