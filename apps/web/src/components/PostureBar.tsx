import { SEVERITIES, type Severity } from "@/lib/finding-types";

const FILL: Record<Severity, string> = {
  CRITICAL: "bg-crit",
  HIGH: "bg-high",
  MEDIUM: "bg-med",
  LOW: "bg-low",
};
const LABEL: Record<Severity, string> = {
  CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", LOW: "Low",
};

/** One bar, split in proportion to open findings per severity. */
export default function PostureBar({ counts }: { counts: { severity: Severity; count: number }[] }) {
  const total = counts.reduce((sum, c) => sum + c.count, 0);
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span className="text-5xl font-semibold tracking-tight">{total}</span>
        <span className="text-base text-muted">open findings need attention</span>
      </div>
      <div
        role="img"
        aria-label={counts.map((c) => `${c.count} ${LABEL[c.severity]}`).join(", ")}
        className="mt-5 flex h-4 w-full gap-0.5 overflow-hidden rounded-sm bg-line"
      >
        {SEVERITIES.map((sev) => {
          const count = counts.find((c) => c.severity === sev)?.count ?? 0;
          if (!count || !total) return null;
          return <div key={sev} className={FILL[sev]} style={{ width: `${(count / total) * 100}%` }} />;
        })}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
        {SEVERITIES.map((sev) => {
          const count = counts.find((c) => c.severity === sev)?.count ?? 0;
          return (
            <li key={sev} className="flex items-center gap-2 text-sm">
              <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${FILL[sev]}`} />
              <span className="text-muted">{LABEL[sev]}</span>
              <span className="font-semibold">{count}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
