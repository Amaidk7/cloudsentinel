"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireContext, type AuthContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import {
  addComment, assignFinding, changeStatus, markFixed, simulateFix,
} from "@/lib/services/remediation";

const field = (fd: FormData, name: string) => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

/** Runs one workflow step with uniform error handling. Permission checks live in the services. */
async function guarded(findingId: string, work: (ctx: AuthContext) => Promise<string>): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const ok = await work(ctx);
    revalidatePath(`/findings/${findingId}`);
    revalidatePath("/findings");
    revalidatePath("/remediation");
    return { ok };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "Please check the form." };
    throw e;
  }
}

export async function assignAction(findingId: string, _p: ActionState, fd: FormData) {
  return guarded(findingId, async (ctx) => {
    const r = await assignFinding(ctx, findingId, { assigneeId: field(fd, "assigneeId"), dueAt: field(fd, "dueAt") });
    return `Assigned to ${r.assignee}.`;
  });
}

export async function statusAction(findingId: string, to: "ACKNOWLEDGED" | "IN_PROGRESS" | "OPEN", _p: ActionState, fd: FormData) {
  return guarded(findingId, async (ctx) => {
    await changeStatus(ctx, findingId, { to, reason: field(fd, "reason") });
    return "Status updated.";
  });
}

export async function acceptRiskAction(findingId: string, _p: ActionState, fd: FormData) {
  return guarded(findingId, async (ctx) => {
    await changeStatus(ctx, findingId, { to: "ACCEPTED_RISK", reason: field(fd, "reason"), until: field(fd, "until") });
    return "Risk accepted.";
  });
}

export async function markFixedAction(findingId: string, _p: ActionState, _fd: FormData) {
  return guarded(findingId, async (ctx) => {
    await markFixed(ctx, findingId);
    return "Marked as fixed. Run a scan to verify it.";
  });
}

export async function simulateFixAction(findingId: string, _p: ActionState, _fd: FormData) {
  return guarded(findingId, async (ctx) => {
    await simulateFix(ctx, findingId);
    return "Fix applied in the demo cloud. Run a scan to verify it.";
  });
}

export async function commentAction(findingId: string, _p: ActionState, fd: FormData) {
  return guarded(findingId, async (ctx) => {
    await addComment(ctx, findingId, { body: field(fd, "body") });
    return "Comment added.";
  });
}
