import { describe, expect, it } from "vitest";
import { can, canAssignRole, ROLES } from "@/lib/permissions";

describe("permission matrix", () => {
  it("viewer is strictly read-only", () => {
    for (const p of ["scans:run", "findings:triage", "findings:remediate", "findings:comment",
      "accounts:manage", "members:manage", "org:manage"] as const) {
      expect(can("VIEWER", p)).toBe(false);
    }
    expect(can("VIEWER", "findings:read")).toBe(true);
    expect(can("VIEWER", "audit:read")).toBe(true);
  });

  it("developer works only on assigned findings", () => {
    expect(can("DEVELOPER", "findings:read_assigned")).toBe(true);
    expect(can("DEVELOPER", "findings:remediate")).toBe(true);
    expect(can("DEVELOPER", "findings:read")).toBe(false);
    expect(can("DEVELOPER", "scans:run")).toBe(false);
    expect(can("DEVELOPER", "inventory:read")).toBe(false);
  });

  it("analyst can scan and triage but not manage people or accounts", () => {
    expect(can("ANALYST", "scans:run")).toBe(true);
    expect(can("ANALYST", "findings:triage")).toBe(true);
    expect(can("ANALYST", "members:manage")).toBe(false);
    expect(can("ANALYST", "accounts:manage")).toBe(false);
  });

  it("admin manages members and accounts but not the organization itself", () => {
    expect(can("ADMIN", "members:manage")).toBe(true);
    expect(can("ADMIN", "accounts:manage")).toBe(true);
    expect(can("ADMIN", "org:manage")).toBe(false);
  });

  it("only owners and admins can accept a risk", () => {
    expect(ROLES.filter((r) => can(r, "findings:accept_risk"))).toEqual(["OWNER", "ADMIN"]);
  });

  it("only the owner has org:manage", () => {
    expect(ROLES.filter((r) => can(r, "org:manage"))).toEqual(["OWNER"]);
  });
});

describe("role assignment", () => {
  it("owner can assign every role", () => {
    for (const r of ROLES) expect(canAssignRole("OWNER", r)).toBe(true);
  });
  it("admin cannot create owners or admins", () => {
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("ADMIN", "ADMIN")).toBe(false);
    expect(canAssignRole("ADMIN", "ANALYST")).toBe(true);
  });
  it("others cannot assign anything", () => {
    for (const actor of ["ANALYST", "DEVELOPER", "VIEWER"] as const) {
      for (const r of ROLES) expect(canAssignRole(actor, r)).toBe(false);
    }
  });
});
