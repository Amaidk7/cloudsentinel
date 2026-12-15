import { SEVERITIES, type Severity } from "@/lib/finding-types";

const LAYERS: Severity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]; // bottom -> top
const FILL: Record<Severity, string> = { CRITICAL: "fill-crit", HIGH: "fill-high", MEDIUM: "fill-med", LOW: "fill-low" };
const LABEL: Record<Severity, string> = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", LOW: "Low" };

const W = 720, H = 180, PAD_L = 28, PAD_B = 22, PAD_T = 8;

/** Stacked area chart drawn as plain SVG on the server (no chart library, no client JavaScript). */
export default function TrendChart({ dates, series }: { dates: string[]; series: Record<string, number[]> }) {
  const n = dates.length;
  const totals = dates.map((_, i) => LAYERS.reduce((sum, s) => sum + (series[s]?.[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const x = (i: number) => PAD_L + (i / Math.max(1, n - 1)) * (W - PAD_L - 4);
  const y = (v: number) => PAD_T + (1 - v / max) * (H - PAD_T - PAD_B);

  const cumulative = LAYERS.map((_, li) =>
    dates.map((_, i) => LAYERS.slice(0, li + 1).reduce((sum, s) => sum + (series[s]?.[i] ?? 0), 0)),
  );
  const areas = LAYERS.map((sev, li) => {
    const top = cumulative[li].map((v, i) => `${x(i)},${y(v)}`);
    const bottom = (li === 0 ? dates.map(() => 0) : cumulative[li - 1]).map((v, i) => `${x(i)},${y(v)}`).reverse();
    return { sev, points: [...top, ...bottom].join(" ") };
  });

  const today = totals[n - 1] ?? 0;
  const start = totals[0] ?? 0;
  const summary = `Unresolved findings over the last ${n} days: ${start} at the start, ${today} today.`;
  const ticks = [0, Math.round(max / 2), max];

  if (max === 1 && totals.every((t) => t === 0)) {
    return <p className="text-sm text-muted">No finding history yet. Run a scan to start the trend.</p>;
  }

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-auto w-full">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_L} x2={W - 4} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth="1" />
            <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" className="fill-muted text-[10px]">{t}</text>
          </g>
        ))}
        {areas.map((a) => (
          <polygon key={a.sev} points={a.points} className={FILL[a.sev]} fillOpacity="0.9" />
        ))}
        <text x={PAD_L} y={H - 6} className="fill-muted text-[10px]">{dates[0]}</text>
        <text x={W - 4} y={H - 6} textAnchor="end" className="fill-muted text-[10px]">{dates[n - 1]}</text>
      </svg>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        {SEVERITIES.map((s) => (
          <span key={s} className="flex items-center gap-2">
            <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${FILL[s].replace("fill-", "bg-")}`} />
            <span className="text-muted">{LABEL[s]}</span>
            <span className="font-semibold">{series[s]?.[n - 1] ?? 0}</span>
          </span>
        ))}
      </figcaption>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-accent">View the numbers as a table</summary>
        <div className="mt-2 max-h-56 overflow-auto rounded-md border border-line">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-paper text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Day</th>
                {SEVERITIES.map((s) => <th key={s} scope="col" className="px-3 py-2 font-medium">{LABEL[s]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...dates.keys()].reverse().map((i) => (
                <tr key={dates[i]}>
                  <td className="px-3 py-1.5 font-mono text-xs">{dates[i]}</td>
                  {SEVERITIES.map((s) => <td key={s} className="px-3 py-1.5">{series[s]?.[i] ?? 0}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
