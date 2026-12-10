"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";

/** One small form wired to a server action, with pending text and success/error messages. */
export default function ActionForm({
  action, submitLabel, pendingLabel, children, tone = "primary",
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  pendingLabel: string;
  children?: React.ReactNode;
  tone?: "primary" | "quiet";
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const button =
    tone === "primary"
      ? "bg-ink text-white"
      : "border border-line bg-surface hover:bg-paper";
  return (
    <form action={formAction} className="space-y-3">
      {children}
      <button type="submit" disabled={pending}
        className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${button}`}>
        {pending ? pendingLabel : submitLabel}
      </button>
      {state.error && <p role="alert" className="text-sm text-crit">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-accent">{state.ok}</p>}
    </form>
  );
}
