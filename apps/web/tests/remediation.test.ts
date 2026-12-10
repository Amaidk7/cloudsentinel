import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { canTransition, MANUAL_ALLOWED } from "@/lib/finding-lifecycle";
import { STATUSES } from "@/lib/finding-types";
import { assignSchema, commentSchema, statusChangeSchema } from "@/lib/validation/schemas";

describe("manual lifecycle", () => {
  it("nobody can resolve or reopen by hand", () => {
    for (const from of STATUSES) {
      expect(canTransition(from, "RESOLVED")).toBe(false);
      expect(canTransition(from, "REOPENED")).toBe(false);
    }
  });
  it("normal workflow moves are allowed", () => {
    expect(canTransition("OPEN", "ACKNOWLEDGED")).toBe(true);
    expect(canTransition("ACKNOWLEDGED", "IN_PROGRESS")).toBe(true);
    expect(canTransition("REOPENED", "IN_PROGRESS")).toBe(true);
    expect(canTransition("IN_PROGRESS", "ACCEPTED_RISK")).toBe(true);
    expect(canTransition("ACCEPTED_RISK", "OPEN")).toBe(true);
  });
  it("a resolved finding has no manual moves", () => {
    expect(MANUAL_ALLOWED.RESOLVED).toEqual([]);
  });
});

describe("remediation input schemas", () => {
  it("accepting a risk needs a real reason", () => {
    expect(() => statusChangeSchema.parse({ to: "ACCEPTED_RISK" })).toThrow();
    expect(() => statusChangeSchema.parse({ to: "ACCEPTED_RISK", reason: "ok" })).toThrow();
    expect(statusChangeSchema.parse({ to: "ACCEPTED_RISK", reason: "Legacy system, replaced in Q3" }).to).toBe("ACCEPTED_RISK");
  });
  it("expiry must be in the future but within a year", () => {
    const day = 86_400_000;
    const reason = "Legacy system, replaced soon";
    expect(() => statusChangeSchema.parse({ to: "ACCEPTED_RISK", reason, until: new Date(Date.now() - day).toISOString() })).toThrow();
    expect(() => statusChangeSchema.parse({ to: "ACCEPTED_RISK", reason, until: new Date(Date.now() + 400 * day).toISOString() })).toThrow();
    expect(statusChangeSchema.parse({ to: "ACCEPTED_RISK", reason, until: new Date(Date.now() + 30 * day).toISOString() }).until).toBeInstanceOf(Date);
  });
  it("RESOLVED is not an accepted target", () => {
    expect(() => statusChangeSchema.parse({ to: "RESOLVED" })).toThrow();
  });
  it("assign and comment inputs are validated", () => {
    expect(() => assignSchema.parse({ assigneeId: "" })).toThrow();
    expect(assignSchema.parse({ assigneeId: "u1", dueAt: "" }).dueAt).toBeUndefined();
    expect(() => commentSchema.parse({ body: "   " })).toThrow();
    expect(() => commentSchema.parse({ body: "x".repeat(2001) })).toThrow();
    expect(commentSchema.parse({ body: "  hi  " }).body).toBe("hi");
  });
});

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)("remediation workflow (database)", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let svc: typeof import("@/lib/services/remediation");
  let orgA = "", orgB = "", findingA = "", findingB = "", devId = "", analystId = "", otherDevId = "", adminId = "";

  const ctx = (organizationId: string, role: AuthContext["role"], userId: string): AuthContext => ({ userId, organizationId, role });
  const analyst = () => ctx(orgA, "ANALYST", analystId);
  const dev = () => ctx(orgA, "DEVELOPER", devId);
  const admin = () => ctx(orgA, "ADMIN", adminId);

  beforeAll(async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");
    ({ prisma } = await import("@/lib/db"));
    svc = await import("@/lib/services/remediation");

    await prisma.$executeRawUnsafe(
      `TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
       scan_jobs, cloud_resources, cloud_accounts, security_rules, memberships, users, organizations, simulator_fixes
       RESTART IDENTITY CASCADE`,
    );

    const mk = async (name: string) => {
      const org = await prisma.organization.create({ data: { name } });
      const acc = await prisma.cloudAccount.create({
        data: { organizationId: org.id, displayName: name, externalAccountRef: `ref-${name}`, mode: "SIMULATED" },
      });
      const res = await prisma.cloudResource.create({
        data: { organizationId: org.id, cloudAccountId: acc.id, resourceType: "AWS::S3::Bucket", resourceKey: `b-${name}`,
          region: "us-east-1", configJson: {}, fingerprint: `fp-${name}`, lastSeenAt: new Date() },
      });
      const f = await prisma.finding.create({
        data: { organizationId: org.id, cloudAccountId: acc.id, resourceId: res.id, ruleKey: "S3_PUBLIC_ACCESS_BLOCKED",
          ruleVersion: 1, fingerprint: `f-${name}`, title: "Public bucket", severity: "CRITICAL", status: "OPEN",
          evidenceJson: {}, firstSeenAt: new Date(), lastSeenAt: new Date() },
      });
      return { org: org.id, finding: f.id };
    };
    const a = await mk("OrgA"); const b = await mk("OrgB");
    orgA = a.org; findingA = a.finding; orgB = b.org; findingB = b.finding;

    const user = async (email: string, org: string, role: AuthContext["role"]) => {
      const u = await prisma.user.create({ data: { email, name: email.split("@")[0] } });
      await prisma.membership.create({ data: { organizationId: org, userId: u.id, role } });
      return u.id;
    };
    devId = await user("dev@a.co", orgA, "DEVELOPER");
    otherDevId = await user("dev2@a.co", orgA, "DEVELOPER");
    analystId = await user("analyst@a.co", orgA, "ANALYST");
    adminId = await user("admin@a.co", orgA, "ADMIN");
    await user("owner@b.co", orgB, "OWNER");
  });

  afterAll(async () => { await prisma?.$disconnect(); });

  const history = () => prisma.findingHistory.findMany({ where: { findingId: findingA }, orderBy: { createdAt: "asc" } });

  it("viewer cannot change anything (403)", async () => {
    const viewer = ctx(orgA, "VIEWER", "v1");
    await expect(svc.changeStatus(viewer, findingA, { to: "ACKNOWLEDGED" })).rejects.toMatchObject({ status: 403 });
    await expect(svc.assignFinding(viewer, findingA, { assigneeId: devId })).rejects.toMatchObject({ status: 403 });
    await expect(svc.addComment(viewer, findingA, { body: "hi" })).rejects.toMatchObject({ status: 403 });
    await expect(svc.markFixed(viewer, findingA)).rejects.toMatchObject({ status: 403 });
  });

  it("org A's people cannot touch org B's finding (404)", async () => {
    await expect(svc.changeStatus(analyst(), findingB, { to: "ACKNOWLEDGED" })).rejects.toMatchObject({ status: 404 });
    await expect(svc.assignFinding(analyst(), findingB, { assigneeId: devId })).rejects.toMatchObject({ status: 404 });
    await expect(svc.addComment(analyst(), findingB, { body: "hi" })).rejects.toMatchObject({ status: 404 });
    await expect(svc.markFixed(analyst(), findingB)).rejects.toMatchObject({ status: 404 });
    await expect(svc.simulateFix(analyst(), findingB)).rejects.toMatchObject({ status: 404 });
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: findingB } })).status).toBe("OPEN");
  });

  it("assigning creates one task, audit and history; reassigning updates it", async () => {
    await svc.assignFinding(analyst(), findingA, { assigneeId: devId, dueAt: "2030-01-31" });
    await svc.assignFinding(analyst(), findingA, { assigneeId: otherDevId });
    const tasks = await prisma.remediationTask.findMany({ where: { findingId: findingA } });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].assigneeId).toBe(otherDevId);
    expect(await prisma.auditLog.count({ where: { organizationId: orgA, action: "finding.assigned" } })).toBe(2);
    await svc.assignFinding(analyst(), findingA, { assigneeId: devId });
  });

  it("cannot assign to someone outside the organization (422)", async () => {
    const outsider = await prisma.user.create({ data: { email: "out@x.co", name: "Out" } });
    await expect(svc.assignFinding(analyst(), findingA, { assigneeId: outsider.id })).rejects.toMatchObject({ status: 422 });
  });

  it("a developer works only on findings assigned to them", async () => {
    await expect(svc.markFixed(ctx(orgA, "DEVELOPER", otherDevId), findingA)).rejects.toMatchObject({ status: 404 });
  });

  it("acknowledge, start work and comment are recorded", async () => {
    await svc.changeStatus(analyst(), findingA, { to: "ACKNOWLEDGED" });
    await svc.changeStatus(analyst(), findingA, { to: "IN_PROGRESS" });
    await svc.addComment(dev(), findingA, { body: "Looking at it <script>alert(1)</script>" });
    const h = await history();
    expect(h.filter((x) => x.fromStatus !== x.toStatus).map((x) => x.toStatus)).toEqual(["ACKNOWLEDGED", "IN_PROGRESS"]);
    const c = await prisma.comment.findFirstOrThrow({ where: { findingId: findingA } });
    expect(c.body).toContain("<script>"); // stored as plain text; React escapes it on display
  });

  it("nobody can mark a finding RESOLVED by hand", async () => {
    await expect(svc.changeStatus(admin(), findingA, { to: "RESOLVED" })).rejects.toBeTruthy();
  });

  it("an analyst cannot accept a risk, an admin can (and needs a reason)", async () => {
    await expect(svc.changeStatus(analyst(), findingA, { to: "ACCEPTED_RISK", reason: "legacy system" })).rejects.toMatchObject({ status: 403 });
    await expect(svc.changeStatus(admin(), findingA, { to: "ACCEPTED_RISK" })).rejects.toBeTruthy();
    await svc.changeStatus(admin(), findingA, { to: "ACCEPTED_RISK", reason: "Legacy system, replaced in Q3", until: new Date(Date.now() + 7 * 86_400_000).toISOString() });
    const f = await prisma.finding.findUniqueOrThrow({ where: { id: findingA } });
    expect(f.status).toBe("ACCEPTED_RISK");
    expect(f.acceptedUntil).not.toBeNull();
    await expect(svc.changeStatus(analyst(), findingA, { to: "IN_PROGRESS" })).rejects.toMatchObject({ status: 409 });
    await svc.changeStatus(admin(), findingA, { to: "OPEN" }); // withdraw
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: findingA } })).acceptedUntil).toBeNull();
  });

  it("marking a fix keeps the finding unresolved and the task DONE until a scan verifies it", async () => {
    await svc.markFixed(dev(), findingA);
    const f = await prisma.finding.findUniqueOrThrow({ where: { id: findingA } });
    expect(f.status).toBe("IN_PROGRESS");
    expect((await prisma.remediationTask.findUniqueOrThrow({ where: { findingId: findingA } })).status).toBe("DONE");
    expect(await prisma.auditLog.count({ where: { organizationId: orgA, action: "finding.fix_submitted" } })).toBe(1);
  });

  it("simulating a fix is stored once per rule + resource", async () => {
    await svc.simulateFix(dev(), findingA);
    await svc.simulateFix(dev(), findingA);
    expect(await prisma.simulatorFix.count({ where: { organizationId: orgA } })).toBe(1);
    await expect(svc.simulateFix(analyst(), findingB)).rejects.toMatchObject({ status: 404 });
  });

  it("only admins can reset the demo cloud", async () => {
    await expect(svc.resetSimulator(analyst())).rejects.toMatchObject({ status: 403 });
    expect((await svc.resetSimulator(admin())).removed).toBe(1);
    expect(await prisma.simulatorFix.count({ where: { organizationId: orgA } })).toBe(0);
  });

  it("a resolved finding cannot be worked on again", async () => {
    await prisma.finding.update({ where: { id: findingA }, data: { status: "RESOLVED" } });
    await expect(svc.markFixed(dev(), findingA)).rejects.toMatchObject({ status: 409 });
    await expect(svc.simulateFix(dev(), findingA)).rejects.toMatchObject({ status: 409 });
    await expect(svc.changeStatus(analyst(), findingA, { to: "IN_PROGRESS" })).rejects.toMatchObject({ status: 409 });
  });

  it("a developer's task list shows only their own tasks", async () => {
    const mine = await svc.listTasks(dev(), {});
    expect(mine.items.every((t) => t.assigneeName === "dev")).toBe(true);
    const all = await svc.listTasks(analyst(), {});
    expect(all.total).toBeGreaterThanOrEqual(mine.total);
    expect((await svc.listTasks(ctx(orgB, "OWNER", "o1"), {})).total).toBe(0);
  });
});
