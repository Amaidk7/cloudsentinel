
import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import SeverityBadge from "@/components/SeverityBadge";
import StatusBadge from "@/components/StatusBadge";
import StartScanButton from "@/components/StartScanButton";
import { requirePageContext } from "@/lib/auth/context";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { listTasks } from "@/lib/services/remediation";

export default function RemediationPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  return (
    <Suspense fallback={<p className="p-8">Loading remediation...</p>}>
      <RemediationContent searchParams={searchParams} />
    </Suspense>
  );
}

async function RemediationContent({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await io();

  const ctx = await requirePageContext();
  const sp = await searchParams;
  const { items, total, page, pageSize } = await listTasks(ctx, { page: sp.page ?? "1", pageSize: "15" });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const canScan = can(ctx.role, "scans:run");
  const now = Date.now();
  const pagerClass = "rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-white";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Remediation</h1>
        <p className="mt-1 text-sm text-muted">
          {can(ctx.role, "findings:read") ? "Every assigned fix in your organization." : "Fixes assigned to you."}
        </p>
      </header>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Finding</th>
              <th scope="col" className="px-5 py-3 font-medium">Severity</th>
              <th scope="col" className="px-5 py-3 font-medium">Assignee</th>
              <th scope="col" className="px-5 py-3 font-medium">Due</th>
              <th scope="col" className="px-5 py-3 font-medium">Fix</th>
              <th scope="col" className="px-5 py-3 font-medium">Finding status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-muted">
                Nothing assigned yet. Open a finding and assign it to someone.
              </td></tr>
            )}
            {items.map((t) => {
              const verified = t.finding.status === "RESOLVED";
              const overdue = !verified && t.status !== "DONE" && t.dueAt !== null && new Date(t.dueAt).getTime() < now;
              const fixLabel = verified ? "Verified fixed" : t.status === "DONE" ? "Waiting for verification" : t.status === "IN_PROGRESS" ? "In progress" : "To do";
              return (
                <tr key={t.id}>
                  <td className="px-5 py-4">
                    <Link href={`/findings/${t.finding.id}`} className="font-medium hover:text-accent hover:underline">{t.finding.title}</Link>
                    <p className="mt-0.5 font-mono text-xs text-muted">{t.finding.resourceKey}</p>
                  </td>
                  <td className="px-5 py-4"><SeverityBadge severity={t.finding.severity} /></td>
                  <td className="px-5 py-4">{t.assigneeName ?? "Unassigned"}</td>
                  <td className="px-5 py-4">
                    {t.dueAt ? formatDate(t.dueAt).replace(/, \d\d:\d\d UTC$/, "") : "—"}
                    {overdue && <span className="ml-2 text-xs font-medium text-crit">Overdue</span>}
                  </td>
                  <td className="px-5 py-4">
                    <p>{fixLabel}</p>
                    {canScan && t.status === "DONE" && !verified && (
                      <div className="mt-2"><StartScanButton accountId={t.finding.accountId} label="Verify with re-scan" compact /></div>
                    )}
                  </td>
                  <td className="px-5 py-4"><StatusBadge status={t.finding.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
        <p className="text-muted">{total} tasks · page {Math.min(page, pages)} of {pages}</p>
        <div className="flex gap-2">
          {page > 1 && <Link href={`/remediation?page=${page - 1}`} className={pagerClass}>Previous</Link>}
          {page < pages && <Link href={`/remediation?page=${page + 1}`} className={pagerClass}>Next</Link>}
        </div>
      </nav>
    </div>
  );
}