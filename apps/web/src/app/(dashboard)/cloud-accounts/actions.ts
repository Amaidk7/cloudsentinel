"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { createDemoAccount } from "@/lib/services/accounts";
import { startScan } from "@/lib/services/scans";

export async function createDemoAccountAction() {
  const ctx = await requireContext();
  try {
    await createDemoAccount(ctx);
  } catch (e) {
    if (!(e instanceof AppError)) throw e; // permission/conflict: the page already hides the button
  }
  revalidatePath("/cloud-accounts");
}

export type ScanFormState = { error?: string };

export async function startScanAction(accountId: string, mode: "FULL" | "INCREMENTAL", _prev: ScanFormState, _formData: FormData): Promise<ScanFormState> {
  const ctx = await requireContext();
  let scanId: string;
  try {
    ({ scanId } = await startScan(ctx, accountId, { scanMode: mode }));
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  redirect(`/scans/${scanId}`); // outside try/catch: redirect works by throwing
}
