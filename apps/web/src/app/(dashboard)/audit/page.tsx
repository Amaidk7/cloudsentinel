import { Suspense } from "react";
import Link from "next/link";
import { requirePageContext } from "@/lib/auth/context";
import { auditLabel } from "@/lib/audit-labels";
import { formatDate } from "@/lib/format";
import { listAuditActions, listAuditLogs } from "@/lib/services/audit";
import { io } from "next/cache";

function details(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object") return "";
  return Object.entries(metadata as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== "")
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

export default function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; page?: string }> }) {
  return <Suspense fallback={<p className="text-sm text-muted">Loading audit logs...</p>}><AuditPageContent searchParams={searchParams} /></Suspense>;
}
async function AuditPageContent({ searchParams }: { searchParams: Promise<{ action?: string; page?: string }> }) {
  await io();
  const ctx = await requirePageContext("audit:read");
  const sp = await searchParams;
  const actions = await listAuditActions(ctx);
  // An unknown action in the URL is treated as "no filter" instead of crashing the page.
  const action = actions.includes(sp.action ?? "") ? sp.action : "";
  const { items, total, page, pageSize } = await listAuditLogs(ctx, { action, page: sp.page ?? "1", pageSize: "25" });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const link = (p: number) => {
    const params = new URLSearchParams();
    if (action) params.set("action", action);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `/audit?${qs}` : "/audit";
  };
  const pagerClass = "rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-white";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-muted">Who did what, and when. Entries can never be edited or deleted.</p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-muted">Action</span>
          <select name="action" defaultValue={action} className="rounded-md border border-line bg-surface px-3 py-2">
            <option value="">All actions</option>
            {actions.map((a) => <option key={a} value={a}>{auditLabel(a)}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white">Apply</button>
        {action && <Link href="/audit" className="py-2 text-sm font-medium text-accent hover:underline">Clear</Link>}
      </form>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">When</th>
              <th scope="col" className="px-5 py-3 font-medium">Who</th>
              <th scope="col" className="px-5 py-3 font-medium">What</th>
              <th scope="col" className="px-5 py-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.length === 0 && (
              <tr><td colSpan={4} className="px-5 py-8 text-center text-muted">No audit entries yet.</td></tr>
            )}
            {items.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="whitespace-nowrap px-5 py-3 text-muted">{formatDate(e.createdAt)}</td>
                <td className="px-5 py-3">{e.actor ?? "CloudSentinel (automatic)"}</td>
                <td className="px-5 py-3">
                  <p className="font-medium">{auditLabel(e.action)}</p>
                  <p className="font-mono text-xs text-muted">{e.targetType} · {e.targetId.slice(0, 10)}</p>
                </td>
                <td className="break-words px-5 py-3 font-mono text-xs text-muted">{details(e.metadata)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
        <p className="text-muted">{total} entries · page {Math.min(page, pages)} of {pages}</p>
        <div className="flex gap-2">
          {page > 1 && <Link href={link(page - 1)} className={pagerClass}>Previous</Link>}
          {page < pages && <Link href={link(page + 1)} className={pagerClass}>Next</Link>}
        </div>
      </nav>
    </div>
  );
}
