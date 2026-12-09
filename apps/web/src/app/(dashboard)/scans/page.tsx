
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import ScanStatusBadge from "@/components/ScanStatusBadge";
import { requirePageContext } from "@/lib/auth/context";
import { formatDate } from "@/lib/format";
import { listScans } from "@/lib/services/scans";

export default function ScansPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <Suspense fallback={<p>Loading scans...</p>}>
      <ScansContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ScansContent({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await io();

  const ctx = await requirePageContext("inventory:read");
  const sp = await searchParams;
  const { items, page, pageSize, total } = await listScans(ctx, {
    page: sp.page ?? "1",
    pageSize: "10",
  });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pagerClass =
    "rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-white";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Scans</h1>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Started</th>
              <th scope="col" className="px-5 py-3 font-medium">Account</th>
              <th scope="col" className="px-5 py-3 font-medium">Status</th>
              <th scope="col" className="px-5 py-3 font-medium">Resources</th>
              <th scope="col" className="px-5 py-3 font-medium">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-muted">
                  No scans yet. Start one from{" "}
                  <Link href="/cloud-accounts" className="font-medium text-accent hover:underline">
                    Cloud accounts
                  </Link>.
                </td>
              </tr>
            )}
            {items.map((s) => (
              <tr key={s.id}>
                <td className="px-5 py-4">{formatDate(s.createdAt)}</td>
                <td className="px-5 py-4">{s.accountName}</td>
                <td className="px-5 py-4">
                  <ScanStatusBadge status={s.status} />
                </td>
                <td className="px-5 py-4">{s.resourcesSeen}</td>
                <td className="px-5 py-4 text-right">
                  <Link href={`/scans/${s.id}`} className="font-medium text-accent hover:underline">
                    Open
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
        <p className="text-muted">
          {total} scans · page {Math.min(page, pages)} of {pages}
        </p>
        <div className="flex gap-2">
          {page > 1 && (
            <Link href={`/scans?page=${page - 1}`} className={pagerClass}>
              Previous
            </Link>
          )}
          {page < pages && (
            <Link href={`/scans?page=${page + 1}`} className={pagerClass}>
              Next
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
