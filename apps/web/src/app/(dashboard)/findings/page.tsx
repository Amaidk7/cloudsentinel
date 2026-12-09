import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageContext } from "@/lib/auth/context";
import { can } from "@/lib/permissions";
import SeverityBadge from "@/components/SeverityBadge";
import StatusBadge from "@/components/StatusBadge";
import { demoFindings, SEVERITIES, type Severity } from "@/lib/demo-data";

export default async function FindingsPage({
  searchParams,
}: {
  searchParams: Promise<{ severity?: string }>;
}) {
  const ctx = await requirePageContext();
  if (!can(ctx.role, "findings:read") && !can(ctx.role, "findings:read_assigned")) {
    redirect("/forbidden");
  }
  const { severity } = await searchParams;
  const active = SEVERITIES.includes(severity as Severity) ? (severity as Severity) : undefined;
  const rows = active ? demoFindings.filter((f) => f.severity === active) : demoFindings;

  const tab = (isActive: boolean) =>
    `rounded-md border px-3 py-1.5 text-sm font-medium ${
      isActive ? "border-ink bg-ink text-white" : "border-line bg-surface hover:bg-white"
    }`;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Findings</h1>

      <nav aria-label="Filter by severity" className="flex flex-wrap gap-2">
        <Link href="/findings" className={tab(!active)}>All</Link>
        {SEVERITIES.map((s) => (
          <Link key={s} href={`/findings?severity=${s}`} className={tab(active === s)}>
            {s.charAt(0) + s.slice(1).toLowerCase()}
          </Link>
        ))}
      </nav>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Finding</th>
              <th scope="col" className="px-5 py-3 font-medium">Severity</th>
              <th scope="col" className="px-5 py-3 font-medium">Status</th>
              <th scope="col" className="px-5 py-3 font-medium">Last seen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr><td colSpan={4} className="px-5 py-8 text-center text-muted">No findings match this filter.</td></tr>
            )}
            {rows.map((f) => (
              <tr key={f.id}>
                <td className="px-5 py-4">
                  <p className="font-medium">{f.title}</p>
                  <p className="mt-0.5 font-mono text-xs text-muted">{f.resourceType} · {f.resourceKey}</p>
                </td>
                <td className="px-5 py-4"><SeverityBadge severity={f.severity} /></td>
                <td className="px-5 py-4"><StatusBadge status={f.status} /></td>
                <td className="px-5 py-4 text-muted">{f.lastSeen}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">Showing demo data. Real findings, pagination and detail pages arrive in later stages.</p>
    </div>
  );
}
