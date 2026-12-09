
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import SeverityBadge from "@/components/SeverityBadge";
import StatusBadge from "@/components/StatusBadge";
import { requirePageContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { resourceTypeLabel } from "@/lib/resource-types";
import { getFinding } from "@/lib/services/findings";

export default function FindingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading finding...</p>}>
      <FindingDetailContent params={params} />
    </Suspense>
  );
}

async function FindingDetailContent({ params }: { params: Promise<{ id: string }> }) {
  await io();

  const ctx = await requirePageContext();
  const { id } = await params;

  let f;
  try {
    f = await getFinding(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/findings" className="text-sm font-medium text-accent hover:underline">← All findings</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{f.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <SeverityBadge severity={f.severity} />
          <StatusBadge status={f.status} />
          <span className="font-mono text-xs text-muted">{f.ruleKey} · v{f.ruleVersion}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">How to fix it</h2>
            <p className="mt-2 text-sm leading-relaxed">{f.remediation || "No remediation text available."}</p>
            <p className="mt-3 text-xs text-muted">
              CloudSentinel never changes your cloud. Apply the fix yourself, then re-scan to verify it.
            </p>
          </section>

          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">Evidence</h2>
            <pre className="mt-3 overflow-x-auto rounded-md bg-paper p-3 font-mono text-xs leading-relaxed">
              {JSON.stringify(f.evidence, null, 2)}
            </pre>
          </section>

          <section className="rounded-lg border border-line bg-surface">
            <h2 className="border-b border-line px-5 py-4 font-semibold">History</h2>
            <ol className="divide-y divide-line">
              {f.history.map((h) => (
                <li key={h.id} className="px-5 py-3 text-sm">
                  <p>
                    <span className="font-medium">{h.from ? `${h.from.replace("_", " ").toLowerCase()} → ` : "Created as "}{h.to.replace("_", " ").toLowerCase()}</span>
                    <span className="text-muted"> · {h.by} · {formatDate(h.at)}</span>
                  </p>
                  {h.note && <p className="mt-0.5 text-muted">{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="lg:col-span-2">
          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">Affected resource</h2>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Type</dt><dd>{resourceTypeLabel(f.resource.type)}</dd>
              <dt className="text-muted">Name</dt><dd className="break-all font-mono text-xs">{f.resource.key}</dd>
              <dt className="text-muted">Region</dt><dd className="font-mono text-xs">{f.resource.region}</dd>
              <dt className="text-muted">Account</dt><dd>{f.accountName}</dd>
              <dt className="text-muted">First seen</dt><dd>{formatDate(f.firstSeenAt)}</dd>
              <dt className="text-muted">Last seen</dt><dd>{formatDate(f.lastSeenAt)}</dd>
              {f.resolvedAt && (<><dt className="text-muted">Resolved</dt><dd>{formatDate(f.resolvedAt)}</dd></>)}
              <dt className="text-muted">Returned</dt><dd>{f.recurrenceCount} {f.recurrenceCount === 1 ? "time" : "times"}</dd>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
