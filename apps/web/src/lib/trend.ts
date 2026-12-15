// Turns finding history into "how many unresolved findings were there on each day".
// Pure functions: no database, easy to test.

export interface TrendEvent {
  at: Date;
  from: string | null; // null = the finding was created
  to: string;
  severity: string;
}

/** +1 when a finding becomes unresolved, -1 when it is resolved, otherwise 0. */
export function trendDelta(e: Pick<TrendEvent, "from" | "to">): number {
  if (e.from === null) return 1; // created
  if (e.to === "RESOLVED" && e.from !== "RESOLVED") return -1;
  if (e.to === "REOPENED" && e.from === "RESOLVED") return 1;
  return 0; // notes, acknowledge, accept risk... do not change "unresolved"
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function computeTrend(events: TrendEvent[], days: number, now: Date, severities: readonly string[]) {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dates = Array.from({ length: days }, (_, i) => dayKey(new Date(end - (days - 1 - i) * 86_400_000)));
  const firstDay = dates[0];
  const lastDay = dates[days - 1];

  const baseline: Record<string, number> = Object.fromEntries(severities.map((s) => [s, 0]));
  const perDay: Record<string, Record<string, number>> = {};

  for (const e of events) {
    const delta = trendDelta(e);
    if (delta === 0 || !(e.severity in baseline)) continue;
    const key = dayKey(e.at);
    if (key < firstDay) baseline[e.severity] += delta; // happened before the window
    else if (key <= lastDay) {
      perDay[key] ??= {};
      perDay[key][e.severity] = (perDay[key][e.severity] ?? 0) + delta;
    }
  }

  const series: Record<string, number[]> = {};
  for (const sev of severities) {
    let running = baseline[sev];
    series[sev] = dates.map((d) => {
      running += perDay[d]?.[sev] ?? 0;
      return Math.max(0, running);
    });
  }
  return { dates, series };
}
