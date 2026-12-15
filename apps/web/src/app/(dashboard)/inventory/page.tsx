import { Suspense } from "react";
import Link from "next/link";
import DemoBadge from "@/components/DemoBadge";
import { prisma } from "@/lib/db";
import { requirePageContext } from "@/lib/auth/context";
import { RESOURCE_TYPES, resourceTypeLabel } from "@/lib/resource-types";
import { io } from "next/cache";

const PAGE_SIZE = 10;

type Params = { q?: string; type?: string; page?: string };

export default function InventoryPage({ searchParams }: { searchParams: Promise<Params> }) {
  return <Suspense fallback={<p className="text-sm text-muted">Loading inventory...</p>}><InventoryPageContent searchParams={searchParams} /></Suspense>;
}
async function InventoryPageContent({ searchParams }: { searchParams: Promise<Params> }) {
  await io();
  const ctx = await requirePageContext("inventory:read");
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const type = RESOURCE_TYPES.find((t) => t.value === sp.type)?.value;
  const q = (sp.q ?? "").trim().slice(0, 100);

  let rows: Awaited<ReturnType<typeof prisma.cloudResource.findMany>> = [];
  let total = 0;
  let state: "ok" | "empty-db" | "error" = "ok";

  try {
    const organizationId: string | null = ctx.organizationId; // from the verified session, never from the URL
    if (!organizationId) {
      state = "empty-db";
    } else {
      const where = {
        organizationId,
        ...(type ? { resourceType: type } : {}),
        ...(q ? { resourceKey: { contains: q, mode: "insensitive" as const } } : {}),
      };
      [rows, total] = await Promise.all([
        prisma.cloudResource.findMany({
          where,
          orderBy: [{ resourceType: "asc" }, { resourceKey: "asc" }],
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
        }),
        prisma.cloudResource.count({ where }),
      ]);
    }
  } catch {
    state = "error";
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (type) params.set("type", type);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `/inventory?${qs}` : "/inventory";
  };
  const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const pagerClass = "rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-white";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
        <DemoBadge />
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-muted">Search by name</span>
          <input name="q" defaultValue={q} maxLength={100}
            className="w-56 rounded-md border border-line bg-surface px-3 py-2" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted">Resource type</span>
          <select name="type" defaultValue={type ?? ""}
            className="rounded-md border border-line bg-surface px-3 py-2">
            <option value="">All types</option>
            {RESOURCE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white">Apply</button>
        {(q || type) && <Link href="/inventory" className="py-2 text-sm font-medium text-accent hover:underline">Clear</Link>}
      </form>

      {state === "error" && (
        <p role="alert" className="rounded-lg border border-crit/40 bg-crit/5 p-4 text-sm text-crit">
          Could not reach the database. Is Docker running (<code>docker compose up -d</code>)?
        </p>
      )}
      {state === "empty-db" && (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm">
          No data yet. Add the demo account on the Cloud accounts page.
        </p>
      )}

      {state === "ok" && (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Resource</th>
                  <th scope="col" className="px-5 py-3 font-medium">Type</th>
                  <th scope="col" className="px-5 py-3 font-medium">Region</th>
                  <th scope="col" className="px-5 py-3 font-medium">Tags</th>
                  <th scope="col" className="px-5 py-3 font-medium">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-8 text-center text-muted">No resources match.</td></tr>
                )}
                {rows.map((r) => {
                  const tags = Object.entries((r.tagsJson ?? {}) as Record<string, string>).slice(0, 3);
                  return (
                    <tr key={r.id}>
                      <td className="px-5 py-4 font-mono text-xs">{r.resourceKey}</td>
                      <td className="px-5 py-4">{resourceTypeLabel(r.resourceType)}</td>
                      <td className="px-5 py-4 font-mono text-xs">{r.region}</td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1">
                          {tags.length === 0 && <span className="text-muted">None</span>}
                          {tags.map(([k, v]) => (
                            <span key={k} className="rounded border border-line bg-paper px-1.5 py-0.5 text-xs">{k}={v}</span>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-muted">
                        {fmt.format(r.lastSeenAt)}
                        {r.missingSince && (
                          <span className="ml-2 rounded border border-med/50 bg-med/10 px-1.5 py-0.5 text-xs font-medium text-med">
                            No longer found
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
            <p className="text-muted">{total} resources · page {Math.min(page, pages)} of {pages}</p>
            <div className="flex gap-2">
              {page > 1 && <Link href={link(page - 1)} className={pagerClass}>Previous</Link>}
              {page < pages && <Link href={link(page + 1)} className={pagerClass}>Next</Link>}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
