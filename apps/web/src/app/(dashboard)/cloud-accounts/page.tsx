import { Suspense } from "react";
import DemoBadge from "@/components/DemoBadge";
import { requirePageContext } from "@/lib/auth/context";
import { can } from "@/lib/permissions";
import { listCloudAccounts } from "@/lib/services/accounts";
import StartScanButton from "@/components/StartScanButton";
import { createDemoAccountAction } from "./actions";
import { io } from "next/cache";

export default function CloudAccountsPage() {
  return <Suspense fallback={<p className="text-sm text-muted">Loading cloud accounts...</p>}><CloudAccountsPageContent /></Suspense>;
}
async function CloudAccountsPageContent() {
  await io();
  const ctx = await requirePageContext("inventory:read");
  const accounts = await listCloudAccounts(ctx);
  const canManage = can(ctx.role, "accounts:manage");
  const canScan = can(ctx.role, "scans:run");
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
          {canScan ? (
            <div className="mt-6 flex flex-wrap items-start gap-3">
              <StartScanButton accountId={a.id} compact />
              <StartScanButton accountId={a.id} compact mode="INCREMENTAL" label="Quick scan" />
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted">Your role cannot start scans.</p>
          )}
          {canScan && (
            <p className="mt-3 text-xs text-muted">
              A quick scan re-checks only resources that changed. It becomes a full scan if there is no recent full scan.
            </p>
          )}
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
