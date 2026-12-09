export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const STATUSES = [
  "OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED", "RESOLVED", "ACCEPTED_RISK",
] as const;
export type FindingStatus = (typeof STATUSES)[number];

/** Problems nobody has fixed or formally accepted. */
export const OPEN_STATUSES: FindingStatus[] = ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED"];
/** Everything except RESOLVED. Accepted risks stay visible: accepted is not fixed. */
export const ACTIVE_STATUSES: FindingStatus[] = [...OPEN_STATUSES, "ACCEPTED_RISK"];

export const STATUS_LABEL: Record<FindingStatus, string> = {
  OPEN: "Open",
  ACKNOWLEDGED: "Acknowledged",
  IN_PROGRESS: "In progress",
  REOPENED: "Reopened",
  RESOLVED: "Resolved",
  ACCEPTED_RISK: "Accepted risk",
};
