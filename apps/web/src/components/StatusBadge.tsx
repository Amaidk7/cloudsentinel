import type { FindingStatus } from "@/lib/finding-types";

const LABELS: Record<FindingStatus, string> = {
  OPEN: "Open",
  ACKNOWLEDGED: "Acknowledged",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  REOPENED: "Reopened",
  ACCEPTED_RISK: "Accepted risk",
};

export default function StatusBadge({ status }: { status: FindingStatus }) {
  const done = status === "RESOLVED";
  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${
        done ? "border-accent/40 bg-accent/10 text-accent" : "border-line bg-paper text-ink"
      }`}
    >
      {LABELS[status]}
    </span>
  );
}
