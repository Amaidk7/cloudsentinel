const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

/** Server-side date text (UTC, so server and browser always agree). */
export function formatDate(d: Date | string | null | undefined): string {
  return d ? `${fmt.format(new Date(d))} UTC` : "—";
}

/** "5 h", "3 days" ... for an average time-to-fix. */
export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const hours = ms / 3_600_000;
  if (hours < 1) return "under 1 h";
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} days`;
}
