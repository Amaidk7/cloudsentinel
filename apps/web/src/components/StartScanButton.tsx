"use client";

import Link from "next/link";
import { useActionState } from "react";
import { startScanAction, type ScanFormState } from "@/app/(dashboard)/cloud-accounts/actions";

export default function StartScanButton({ accountId, label = "Start scan", compact = false, mode = "FULL" }: { accountId: string; label?: string; compact?: boolean; mode?: "FULL" | "INCREMENTAL" }) {
  const [state, action, pending] = useActionState<ScanFormState, FormData>(
    startScanAction.bind(null, accountId, mode),
    {},
  );
  return (
    <form action={action} className={compact ? "" : "mt-6"}>
      <button type="submit" disabled={pending}
        className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Starting…" : label}
      </button>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-crit">
          {state.error}{" "}
          <Link href="/scans" className="font-medium underline">View scans</Link>
        </p>
      )}
    </form>
  );
}
