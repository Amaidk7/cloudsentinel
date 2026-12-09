const STATUS: Record<string, { label: string; dot: string; text: string }> = {
  QUEUED: { label: "Waiting for worker", dot: "bg-muted", text: "text-muted" },
  RUNNING: { label: "Scanning", dot: "bg-low", text: "text-low" },
  SUCCEEDED: { label: "Completed", dot: "bg-accent", text: "text-accent" },
  PARTIAL: { label: "Completed with errors", dot: "bg-med", text: "text-med" },
  FAILED: { label: "Failed", dot: "bg-crit", text: "text-crit" },
  CANCELLED: { label: "Cancelled", dot: "bg-muted", text: "text-muted" },
};

export default function ScanStatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.QUEUED;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${s.text}`}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
