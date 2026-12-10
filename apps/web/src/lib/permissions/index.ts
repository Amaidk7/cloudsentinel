// Role-based access control. Pure functions: easy to test, no database, no framework.

export const ROLES = ["OWNER", "ADMIN", "ANALYST", "DEVELOPER", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | "dashboard:read"
  | "inventory:read"
  | "findings:read"
  | "findings:read_assigned"
  | "findings:triage" // assign owners, acknowledge, accept risk
  | "findings:remediate" // mark fixed / in progress
  | "findings:accept_risk" // formally accept a risk (owner/admin only)
  | "findings:comment"
  | "scans:run"
  | "accounts:manage"
  | "members:manage"
  | "audit:read"
  | "org:manage";

const READ_ONLY: Permission[] = ["dashboard:read", "inventory:read", "findings:read", "audit:read"];

const VIEWER = new Set<Permission>(READ_ONLY);
const DEVELOPER = new Set<Permission>([
  "dashboard:read",
  "findings:read_assigned",
  "findings:remediate",
  "findings:comment",
]);
const ANALYST = new Set<Permission>([
  ...READ_ONLY,
  "scans:run",
  "findings:triage",
  "findings:remediate",
  "findings:comment",
]);
const ADMIN = new Set<Permission>([...ANALYST, "accounts:manage", "members:manage", "findings:accept_risk"]);
const OWNER = new Set<Permission>([...ADMIN, "org:manage"]);

const MATRIX: Record<Role, ReadonlySet<Permission>> = {
  OWNER, ADMIN, ANALYST, DEVELOPER, VIEWER,
};

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner", ADMIN: "Admin", ANALYST: "Analyst", DEVELOPER: "Developer", VIEWER: "Viewer",
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role]?.has(permission) ?? false;
}

/** Owners can hand out any role. Admins cannot create owners or other admins. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return target === "ANALYST" || target === "DEVELOPER" || target === "VIEWER";
  return false;
}
