// Needs the separate test database with ALL migrations applied, including the append-only trigger
// (see README, Stage 8).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)("audit log (database)", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let svc: typeof import("@/lib/services/audit");
  let orgA = "", orgB = "", userA = "";

  const ctx = (organizationId: string, role: AuthContext["role"]): AuthContext => ({ userId: userA, organizationId, role });

  beforeAll(async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");
    ({ prisma } = await import("@/lib/db"));
    svc = await import("@/lib/services/audit");

    await prisma.$executeRawUnsafe(
      `TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
       scan_jobs, cloud_resources, cloud_accounts, security_rules, memberships, users, organizations
       RESTART IDENTITY CASCADE`,
    );
    orgA = (await prisma.organization.create({ data: { name: "AuditA" } })).id;
    orgB = (await prisma.organization.create({ data: { name: "AuditB" } })).id;
    userA = (await prisma.user.create({ data: { email: "a@audit.co", name: "Alice" } })).id;

    const row = (organizationId: string, action: string, metadata: object, actorId: string | null = userA) =>
      prisma.auditLog.create({
        data: { organizationId, actorId, action, targetType: "x", targetId: "t-1", metadataJson: metadata },
      });
    await row(orgA, "member.added", { email: "x@y.co", password: "leak-me-please" }); // simulates a bug that stored a secret
    await row(orgA, "scan.started", { scanMode: "FULL" });
    await row(orgA, "finding.opened", { rule_key: "S3_PUBLIC_ACCESS_BLOCKED" }, null); // written by a scan
    await row(orgB, "simulator.reset", {});
  });

  afterAll(async () => { await prisma?.$disconnect(); });

  it("lists only the caller's organization, newest first", async () => {
    const r = await svc.listAuditLogs(ctx(orgA, "VIEWER"), {});
    expect(r.total).toBe(3);
    expect(r.items.map((i) => i.action)).toEqual(["finding.opened", "scan.started", "member.added"]);
    expect(r.items[0].actor).toBeNull(); // automatic
    expect(r.items.some((i) => i.action === "simulator.reset")).toBe(false);
  });

  it("filters by action", async () => {
    const r = await svc.listAuditLogs(ctx(orgA, "ANALYST"), { action: "scan.started" });
    expect(r.items).toHaveLength(1);
  });

  it("redacts secrets even if one was stored by mistake", async () => {
    const r = await svc.listAuditLogs(ctx(orgA, "OWNER"), {});
    expect(JSON.stringify(r)).not.toContain("leak-me-please");
  });

  it("developers cannot read the audit log (403)", async () => {
    await expect(svc.listAuditLogs(ctx(orgA, "DEVELOPER"), {})).rejects.toMatchObject({ status: 403 });
    await expect(svc.listAuditActions(ctx(orgA, "DEVELOPER"))).rejects.toMatchObject({ status: 403 });
  });

  it("rejects strange filter values and oversized pages", async () => {
    await expect(svc.listAuditLogs(ctx(orgA, "VIEWER"), { action: "x'; DROP TABLE audit_logs;--" })).rejects.toBeTruthy();
    await expect(svc.listAuditLogs(ctx(orgA, "VIEWER"), { pageSize: "1000" })).rejects.toBeTruthy();
  });

  it("the action list is scoped to the organization", async () => {
    const actions = await svc.listAuditActions(ctx(orgA, "VIEWER"));
    expect(actions).toContain("scan.started");
    expect(actions).not.toContain("simulator.reset");
  });

  it("the database refuses to change or delete audit rows (append-only trigger)", async () => {
    const one = await prisma.auditLog.findFirstOrThrow({ where: { organizationId: orgA } });
    await expect(prisma.auditLog.update({ where: { id: one.id }, data: { action: "tampered" } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: one.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.deleteMany({ where: { organizationId: orgA } })).rejects.toThrow(/append-only/);
    expect(await prisma.auditLog.count({ where: { organizationId: orgA } })).toBe(3);
  });
});
