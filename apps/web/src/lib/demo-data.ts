// Synthetic demo data for the Stage 1 UI. Replaced by real database queries in later stages.

export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type FindingStatus =
  | "OPEN" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED" | "REOPENED" | "ACCEPTED_RISK";

export const SEVERITIES: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

export interface DemoFinding {
  id: string;
  ruleKey: string;
  title: string;
  severity: Severity;
  status: FindingStatus;
  resourceType: string;
  resourceKey: string;
  lastSeen: string;
}

export const demoFindings: DemoFinding[] = [
  { id: "f1", ruleKey: "S3_PUBLIC_ACCESS_BLOCKED", title: "S3 public access is not fully blocked", severity: "CRITICAL", status: "OPEN", resourceType: "S3 bucket", resourceKey: "demo-customer-records", lastSeen: "12 min ago" },
  { id: "f2", ruleKey: "SG_NO_WORLD_SSH", title: "Security group allows SSH from the internet", severity: "CRITICAL", status: "IN_PROGRESS", resourceType: "Security group", resourceKey: "sg-demo-open", lastSeen: "12 min ago" },
  { id: "f3", ruleKey: "IAM_NO_ADMIN_WILDCARD", title: "IAM policy grants full administrator access", severity: "CRITICAL", status: "ACKNOWLEDGED", resourceType: "IAM policy", resourceKey: "demo-admin-policy", lastSeen: "12 min ago" },
  { id: "f4", ruleKey: "S3_ENCRYPTION_ENABLED", title: "S3 default encryption is not configured", severity: "HIGH", status: "OPEN", resourceType: "S3 bucket", resourceKey: "demo-customer-records", lastSeen: "12 min ago" },
  { id: "f5", ruleKey: "RDS_PUBLIC_ACCESS_DISABLED", title: "RDS instance is publicly accessible", severity: "HIGH", status: "OPEN", resourceType: "RDS instance", resourceKey: "demo-db", lastSeen: "12 min ago" },
  { id: "f6", ruleKey: "RDS_STORAGE_ENCRYPTED", title: "RDS storage encryption is disabled", severity: "HIGH", status: "REOPENED", resourceType: "RDS instance", resourceKey: "demo-db", lastSeen: "12 min ago" },
  { id: "f7", ruleKey: "CLOUDTRAIL_ENABLED", title: "No CloudTrail trail is logging", severity: "HIGH", status: "ACCEPTED_RISK", resourceType: "Account", resourceKey: "demo-account", lastSeen: "12 min ago" },
  { id: "f8", ruleKey: "RDS_BACKUP_RETENTION", title: "RDS backup retention is shorter than 7 days", severity: "MEDIUM", status: "OPEN", resourceType: "RDS instance", resourceKey: "demo-db", lastSeen: "12 min ago" },
  { id: "f9", ruleKey: "S3_VERSIONING_ENABLED", title: "S3 versioning is not enabled", severity: "MEDIUM", status: "RESOLVED", resourceType: "S3 bucket", resourceKey: "demo-logs-archive", lastSeen: "3 days ago" },
  { id: "f10", ruleKey: "S3_ACCESS_LOGGING_ENABLED", title: "S3 server access logging is not enabled", severity: "LOW", status: "OPEN", resourceType: "S3 bucket", resourceKey: "demo-customer-records", lastSeen: "12 min ago" },
];

export interface DemoScan {
  id: string;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  when: string;
  resources: number;
  newFindings: number;
}

export const demoScans: DemoScan[] = [
  { id: "scan-0007", status: "SUCCEEDED", when: "12 minutes ago", resources: 42, newFindings: 0 },
  { id: "scan-0006", status: "SUCCEEDED", when: "Yesterday, 18:02", resources: 42, newFindings: 2 },
  { id: "scan-0005", status: "PARTIAL", when: "2 days ago", resources: 31, newFindings: 1 },
];

export const OPEN_STATUSES: FindingStatus[] = ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED"];

export function countBySeverity(findings: DemoFinding[]) {
  const active = findings.filter((f) => OPEN_STATUSES.includes(f.status));
  return SEVERITIES.map((s) => ({ severity: s, count: active.filter((f) => f.severity === s).length }));
}
