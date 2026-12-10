// Needs the separate test database:  npm run test:db:setup
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// Never talk to a real Redis in tests.
const enqueue = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/queue", () => ({ enqueueScan: enqueue }));

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)("scan API service (database)", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let scans: typeof import("@/lib/services/scans");
  let rate: typeof import("@/lib/rate-limit");
  let orgA = "", orgB = "", accountA = "", accountB = "";
  const userIds: Record<string, string> = {}; // audit_logs.actor_id is a foreign key: users must exist

  const ctx = (organizationId: string, role: AuthContext["role"]): AuthContext => ({
    userId: userIds[role], organizationId, role,
  });

  beforeAll(async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");
    ({ prisma } = await import("@/lib/db"));
    scans = await import("@/lib/services/scans");
    rate = await import("@/lib/rate-limit");

    await prisma.$executeRawUnsafe(
      `TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
       scan_jobs, cloud_resources, cloud_accounts, security_rules, memberships, users, organizations
       RESTART IDENTITY CASCADE`,
    );
    for (const role of ["OWNER", "ANALYST", "VIEWER", "DEVELOPER"]) {
      userIds[role] = (await prisma.user.create({ data: { email: `${role.toLowerCase()}@scan.co`, name: role } })).id;
    }
    const mk = async (name: string) => {
      const org = await prisma.organization.create({ data: { name } });
      const acc = await prisma.cloudAccount.create({
        data: { organizationId: org.id, displayName: name, externalAccountRef: `ref-${name}`, mode: "SIMULATED" },
      });
      return { org: org.id, acc: acc.id };
    };
    const a = await mk("ScanOrgA");
    const b = await mk("ScanOrgB");
    [orgA, accountA, orgB, accountB] = [a.org, a.acc, b.org, b.acc];
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("starting a scan returns QUEUED, saves a row, audits it and enqueues it", async () => {
    const r = await scans.startScan(ctx(orgA, "ANALYST"), accountA, {});
    expect(r.status).toBe("QUEUED");
    const row = await prisma.scanJob.findUnique({ where: { id: r.scanId } });
    expect(row?.organizationId).toBe(orgA);
    expect(enqueue).toHaveBeenCalledWith(r.scanId);
    expect(await prisma.auditLog.count({ where: { organizationId: orgA, action: "scan.started" } })).toBe(1);
  });

  it("refuses a second scan while one is active (409)", async () => {
    await expect(scans.startScan(ctx(orgA, "ANALYST"), accountA, {})).rejects.toMatchObject({ status: 409 });
  });

  it("two simultaneous requests create exactly one scan", async () => {
    rate.resetRateLimits();
    await prisma.scanJob.deleteMany({ where: { cloudAccountId: accountB } });
    const results = await Promise.allSettled([
      scans.startScan(ctx(orgB, "OWNER"), accountB, {}),
      scans.startScan(ctx(orgB, "OWNER"), accountB, {}),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.scanJob.count({ where: { cloudAccountId: accountB } })).toBe(1);
  });

  it("viewer and developer cannot start scans (403)", async () => {
    rate.resetRateLimits();
    await expect(scans.startScan(ctx(orgA, "VIEWER"), accountA, {})).rejects.toMatchObject({ status: 403 });
    await expect(scans.startScan(ctx(orgA, "DEVELOPER"), accountA, {})).rejects.toMatchObject({ status: 403 });
  });

  it("org A cannot start a scan on org B's account (404)", async () => {
    rate.resetRateLimits();
    await expect(scans.startScan(ctx(orgA, "OWNER"), accountB, {})).rejects.toMatchObject({ status: 404 });
  });

  it("org A cannot read or cancel org B's scan (404)", async () => {
    const bScan = await prisma.scanJob.findFirstOrThrow({ where: { organizationId: orgB } });
    await expect(scans.getScan(ctx(orgA, "OWNER"), bScan.id)).rejects.toMatchObject({ status: 404 });
    await expect(scans.cancelScan(ctx(orgA, "OWNER"), bScan.id)).rejects.toMatchObject({ status: 404 });
    const still = await prisma.scanJob.findUniqueOrThrow({ where: { id: bScan.id } });
    expect(still.status).toBe("QUEUED"); // untouched
  });

  it("listScans only returns the caller's scans", async () => {
    const list = await scans.listScans(ctx(orgA, "VIEWER"), {});
    expect(list.items.every((s) => s.accountName === "ScanOrgA")).toBe(true);
    expect(list.total).toBe(1);
  });

  it("cancelling a queued scan cancels it; cancelling again is a 409", async () => {
    const aScan = await prisma.scanJob.findFirstOrThrow({ where: { organizationId: orgA } });
    const r = await scans.cancelScan(ctx(orgA, "ANALYST"), aScan.id);
    expect(r.result).toBe("CANCELLED");
    await expect(scans.cancelScan(ctx(orgA, "ANALYST"), aScan.id)).rejects.toMatchObject({ status: 409 });
  });

  it("cancelling a RUNNING scan only sets the cancel flag", async () => {
    await prisma.scanJob.updateMany({ where: { organizationId: orgB }, data: { status: "RUNNING" } });
    const bScan = await prisma.scanJob.findFirstOrThrow({ where: { organizationId: orgB } });
    const r = await scans.cancelScan(ctx(orgB, "OWNER"), bScan.id);
    expect(r.result).toBe("CANCEL_REQUESTED");
    const row = await prisma.scanJob.findUniqueOrThrow({ where: { id: bScan.id } });
    expect(row.status).toBe("RUNNING");
    expect(row.cancelRequested).toBe(true);
  });

  it("scan creation is rate limited (429)", async () => {
    rate.resetRateLimits();
    await prisma.scanJob.updateMany({ where: { organizationId: orgA }, data: { status: "SUCCEEDED" } });
    let last: unknown;
    for (let i = 0; i < 11; i++) {
      last = await scans.startScan(ctx(orgA, "OWNER"), accountA, {}).catch((e) => e);
      await prisma.scanJob.updateMany({ where: { organizationId: orgA }, data: { status: "SUCCEEDED" } });
    }
    expect(last).toMatchObject({ status: 429 });
  });
});
