import { Suspense } from "react";
import Link from "next/link";
import PostureBar from "@/components/PostureBar";
import ScanStatusBadge from "@/components/ScanStatusBadge";
import SeverityBadge from "@/components/SeverityBadge";
import { requirePageContext } from "@/lib/auth/context";
import TrendChart from "@/components/TrendChart";
import { formatDate, formatDuration } from "@/lib/format";
import { getAnalytics } from "@/lib/services/analytics";
import { getDashboardSummary } from "@/lib/services/findings";
import { io } from "next/cache";

export default function OverviewPage() {
  return <Suspense fallback={<p className="text-sm text-muted">Loading dashboard...</p>}><OverviewPageContent /></Suspense>;
}
async function OverviewPageContent() {
  await io();
  const ctx = await requirePageContext("dashboard:read");
  const [s, analytics] = await Promise.all([getDashboardSummary(ctx), getAnalytics(ctx)]);
  const totalOpen = s.counts.reduce((sum, c) => sum + c.count, 0);
  const noData = totalOpen === 0 && s.resolved === 0 && s.acceptedRisks === 0;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="mt-1 text-sm text-muted">
          {s.resources !== null && `${s.resources} resources inventoried · `}
          {s.resolved} resolved · {s.acceptedRisks} accepted {s.acceptedRisks === 1 ? "risk" : "risks"}
        </p>
      </header>

      <section aria-label="Security posture" className="rounded-lg border border-line bg-surface p-6">
        <PostureBar counts={s.counts} />
        {noData && (
          <p className="mt-5 text-sm text-muted">
            No findings yet. <Link href="/cloud-accounts" className="font-medium text-accent hover:underline">Run a scan</Link> to see your posture.
          </p>
        )}
      </section>

      <section aria-label="Trend" className="rounded-lg border border-line bg-surface p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-semibold">Unresolved findings, last {analytics.days} days</h2>
          <p className="text-sm text-muted">
            Average time to fix: <span className="font-medium text-ink">{formatDuration(analytics.avgTimeToFixMs)}</span>
            {" · "}{analytics.resolvedCount} fixed
          </p>
        </div>
        <TrendChart dates={analytics.trend.dates} series={analytics.trend.series} />
      </section>

      <section aria-label="Most common issues" className="rounded-lg border border-line bg-surface">
        <h2 className="border-b border-line px-5 py-4 font-semibold">Most common open issues</h2>
        <ol className="divide-y divide-line">
          {analytics.topRules.length === 0 && <li className="px-5 py-4 text-sm text-muted">Nothing open right now.</li>}
          {analytics.topRules.map((r) => (
            <li key={r.ruleKey} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <Link href={`/findings?q=${encodeURIComponent(r.ruleKey)}`} className="font-medium hover:text-accent hover:underline">{r.title}</Link>
              <span className="text-muted">{r.count} {r.count === 1 ? "resource" : "resources"}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-lg border border-line bg-surface lg:col-span-3">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-semibold">Fix these first</h2>
            <Link href="/findings?severity=CRITICAL" className="text-sm font-medium text-accent hover:underline">
              All critical findings
            </Link>
          </div>
          <ul className="divide-y divide-line">
            {s.topRisks.length === 0 && <li className="px-5 py-4 text-sm text-muted">No open critical findings.</li>}
            {s.topRisks.map((f) => (
              <li key={f.id} className="px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <Link href={`/findings/${f.id}`} className="font-medium hover:text-accent hover:underline">{f.title}</Link>
                  <SeverityBadge severity={f.severity} />
                </div>
                <p className="mt-1 font-mono text-sm text-muted">{f.resourceKey}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-line bg-surface lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-semibold">Recent scans</h2>
            <Link href="/scans" className="text-sm font-medium text-accent hover:underline">All scans</Link>
          </div>
          <ul className="divide-y divide-line">
            {s.recentScans.length === 0 && <li className="px-5 py-4 text-sm text-muted">No scans yet.</li>}
            {s.recentScans.map((scan) => (
              <li key={scan.id} className="px-5 py-4 text-sm">
                <Link href={`/scans/${scan.id}`} className="font-medium hover:text-accent hover:underline">
                  {formatDate(scan.createdAt)}
                </Link>
                <div className="mt-1 flex items-center justify-between">
                  <ScanStatusBadge status={scan.status} />
                  <span className="text-muted">{scan.resourcesSeen} resources</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
