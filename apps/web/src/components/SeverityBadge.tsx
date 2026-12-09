import type { Severity } from "@/lib/finding-types";

const STYLES: Record<Severity, { dot: string; text: string; label: string }> = {
  CRITICAL: { dot: "bg-crit", text: "text-crit", label: "Critical" },
  HIGH: { dot: "bg-high", text: "text-high", label: "High" },
  MEDIUM: { dot: "bg-med", text: "text-med", label: "Medium" },
  LOW: { dot: "bg-low", text: "text-low", label: "Low" },
};

export default function SeverityBadge({ severity }: { severity: Severity }) {
  const s = STYLES[severity];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${s.text}`}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
