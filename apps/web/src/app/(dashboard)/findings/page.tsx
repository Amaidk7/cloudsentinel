
import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import SeverityBadge from "@/components/SeverityBadge";
import StatusBadge from "@/components/StatusBadge";
import { requirePageContext } from "@/lib/auth/context";
import { SEVERITIES, STATUSES, STATUS_LABEL } from "@/lib/finding-types";
import { formatDate } from "@/lib/format";
import { resourceTypeLabel } from "@/lib/resource-types";
import { listFindings } from "@/lib/services/findings";
import { findingsQuerySchema } from "@/lib/validation/schemas";

const PAGE_SIZE = "15";

export default function FindingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={<p className="p-8">Loading findings...</p>}>
      <FindingsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FindingsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await io();

  const ctx = await requirePageContext();
  const sp = await searchParams;

  const raw = {
    q: sp.q,
    severity: sp.severity,
    status: sp.status,
    page: sp.page,
    pageSize: PAGE_SIZE,
  };

  const query = findingsQuerySchema.safeParse(raw).success
    ? raw
    : { pageSize: PAGE_SIZE };

  const { items, total, page, pageSize, filters } = await listFindings(ctx, query);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  const link = (p: number) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.severity) params.set("severity", filters.severity);
    if (filters.status !== "ACTIVE") params.set("status", filters.status);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `/findings?${qs}` : "/findings";
  };

  const pagerClass =
    "rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-white";

  const filtered =
    filters.q || filters.severity || filters.status !== "ACTIVE";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Findings</h1>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-muted">Search</span>
          <input
            name="q"
            defaultValue={filters.q}
            maxLength={100}
            placeholder="Title, rule or resource"
            className="w-60 rounded-md border border-line bg-surface px-3 py-2"
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-muted">Severity</span>
          <select
            name="severity"
            defaultValue={filters.severity}
            className="rounded-md border border-line bg-surface px-3 py-2"
          >
            <option value="">All</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0) + s.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-muted">Status</span>
          <select
            name="status"
            defaultValue={filters.status}
            className="rounded-md border border-line bg-surface px-3 py-2"
          >
            <option value="ACTIVE">Active (not resolved)</option>
            <option value="ALL">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white"
        >
          Apply
        </button>

        {filtered && (
          <Link
            href="/findings"
            className="py-2 text-sm font-medium text-accent hover:underline"
          >
            Clear
          </Link>
        )}
      </form>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Finding</th>
              <th scope="col" className="px-5 py-3 font-medium">Severity</th>
              <th scope="col" className="px-5 py-3 font-medium">Status</th>
              <th scope="col" className="px-5 py-3 font-medium">Last seen</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-line">
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-muted">
                  {filtered
                    ? "No findings match these filters."
                    : "No findings yet. Run a scan from Cloud accounts."}
                </td>
              </tr>
            )}

            {items.map((f) => (
              <tr key={f.id}>
                <td className="px-5 py-4">
                  <Link
                    href={`/findings/${f.id}`}
                    className="font-medium hover:text-accent hover:underline"
                  >
                    {f.title}
                  </Link>
                  <p className="mt-0.5 font-mono text-xs text-muted">
                    {resourceTypeLabel(f.resource.type)} · {f.resource.key}
                  </p>
                </td>

                <td className="px-5 py-4">
                  <SeverityBadge severity={f.severity} />
                </td>

                <td className="px-5 py-4">
                  <StatusBadge status={f.status} />
                  {f.recurrenceCount > 0 && (
                    <span className="ml-2 text-xs text-muted">
                      returned {f.recurrenceCount}×
                    </span>
                  )}
                </td>

                <td className="px-5 py-4 text-muted">
                  {formatDate(f.lastSeenAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav
        aria-label="Pagination"
        className="flex items-center justify-between text-sm"
      >
        <p className="text-muted">
          {total} findings · page {Math.min(page, pages)} of {pages}
        </p>

        <div className="flex gap-2">
          {page > 1 && (
            <Link href={link(page - 1)} className={pagerClass}>
              Previous
            </Link>
          )}
          {page < pages && (
            <Link href={link(page + 1)} className={pagerClass}>
              Next
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}