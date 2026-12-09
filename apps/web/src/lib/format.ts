const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

/** Server-side date text (UTC, so server and browser always agree). */
export function formatDate(d: Date | string | null | undefined): string {
  return d ? `${fmt.format(new Date(d))} UTC` : "—";
}
