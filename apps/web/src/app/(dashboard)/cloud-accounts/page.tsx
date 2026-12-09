
import { Suspense } from "react";
import { io } from "next/cache";
import DemoBadge from "@/components/DemoBadge";
import { requirePageContext } from "@/lib/auth/context";
import { can } from "@/lib/permissions";
import { listCloudAccounts } from "@/lib/services/accounts";
import { createDemoAccountAction } from "./actions";

export default function CloudAccountsPage() {
  return (
    <Suspense fallback={<p>Loading cloud accounts...</p>}>
      <CloudAccountsContent />
    </Suspense>
  );
}

async function CloudAccountsContent() {
  await io();

  const ctx = await requirePageContext("inventory:read");
  const accounts = await listCloudAccounts(ctx);
  const canManage = can(ctx.role, "accounts:manage");
  const hasDemo = accounts.some((a) => a.mode === "SIMULATED");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Cloud accounts</h1>

      {accounts.length === 0 && (
        <p className="max-w-xl rounded-lg border border-line bg-surface p-5 text-sm">
          No cloud account yet.{" "}
          {canManage ? "Add the demo AWS account to explore CloudSentinel with synthetic data." : "Ask an admin to add one."}
        </p>
      )}

      {accounts.map((a) => (
        <section key={a.id} className="max-w-xl rounded-lg border border-line bg-surface p-6">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">{a.displayName}</h2>
            {a.mode === "SIMULATED" && <DemoBadge />}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted">Provider</dt><dd className="uppercase">{a.provider}</dd>
            <dt className="text-muted">Account reference</dt><dd className="font-mono">{a.externalAccountRef}</dd>
            <dt className="text-muted">Resources</dt><dd>{a._count.resources}</dd>
          </dl>
          <button type="button" disabled
            className="mt-6 cursor-not-allowed rounded-md bg-ink/30 px-4 py-2 text-sm font-medium text-white">
            Start scan
          </button>
          <p className="mt-2 text-sm text-muted">Scanning is switched on in Stage 5 (background worker).</p>
        </section>
      ))}

      {canManage && !hasDemo && (
        <form action={createDemoAccountAction}>
          <button type="submit" className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white">
            Add demo AWS account
          </button>
        </form>
      )}
    </div>
  );
}
