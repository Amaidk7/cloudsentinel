
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { requirePageContext } from "@/lib/auth/context";
import DemoBadge from "@/components/DemoBadge";
import PostureBar from "@/components/PostureBar";
import SeverityBadge from "@/components/SeverityBadge";
import { countBySeverity, demoFindings, demoScans, OPEN_STATUSES } from "@/lib/demo-data";

export default function OverviewPage() {
  return (
    <Suspense fallback={<p>Loading overview...</p>}>
      <OverviewContent />
    </Suspense>
  );
}

async function OverviewContent() {
  await io();
  await requirePageContext("dashboard:read");

  const counts = countBySeverity(demoFindings);
  const topRisks = demoFindings
    .filter((f) => OPEN_STATUSES.includes(f.status) && f.severity === "CRITICAL")
    .slice(0, 4);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Demo Production</h1>
        <DemoBadge />
        <p className="w-full text-sm text-muted">Last scan finished 12 minutes ago · 42 resources checked</p>
      </header>

      <section aria-label="Security posture" className="rounded-lg border border-line bg-surface p-6">
        <PostureBar counts={counts} />
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-lg border border-line bg-surface lg:col-span-3">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-semibold">Fix these first</h2>
            <Link href="/findings?severity=CRITICAL" className="text-sm font-medium text-accent underline-offset-2 hover:underline">
              See all critical findings
            </Link>
          </div>
          <ul className="divide-y divide-line">
            {topRisks.map((f) => (
              <li key={f.id} className="px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">{f.title}</p>
                  <SeverityBadge severity={f.severity} />
                </div>
                <p className="mt-1 font-mono text-sm text-muted">{f.resourceKey}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-line bg-surface lg:col-span-2">
          <h2 className="border-b border-line px-5 py-4 font-semibold">Recent scans</h2>
          <ul className="divide-y divide-line">
            {demoScans.map((s) => (
              <li key={s.id} className="px-5 py-4 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium">{s.when}</span>
                  <span className={s.status === "SUCCEEDED" ? "text-accent" : "text-med"}>
                    {s.status === "SUCCEEDED" ? "Completed" : "Partial result"}
                  </span>
                </div>
                <p className="mt-1 text-muted">
                  {s.resources} resources · {s.newFindings} new {s.newFindings === 1 ? "finding" : "findings"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
