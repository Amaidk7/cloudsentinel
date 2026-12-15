import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { findingsQuerySchema } from "@/lib/validation/schemas";

describe("findings filter schema", () => {
  it("blank form values mean 'not set'", () => {
    const q = findingsQuerySchema.parse({ q: "", severity: "", status: "", page: "1", pageSize: "15" });
    expect(q).toMatchObject({ status: "ACTIVE", page: 1, pageSize: 15 });
    expect(q.severity).toBeUndefined();
  });
  it("rejects unknown values and oversized pages", () => {
    expect(() => findingsQuerySchema.parse({ severity: "SUPER" })).toThrow();
    expect(() => findingsQuerySchema.parse({ status: "DELETED" })).toThrow();
    expect(() => findingsQuerySchema.parse({ pageSize: "1000" })).toThrow();
    expect(() => findingsQuerySchema.parse({ q: "x".repeat(101) })).toThrow();
  });
});

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)("findings service (database)", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let svc: typeof import("@/lib/services/findings");
  let orgA = "", orgB = "", devId = "";
  let critA = "", resolvedA = "", findingB = "";

  const ctx = (organizationId: string, role: AuthContext["role"], userId = "u-x"): AuthContext => ({
    userId, organizationId, role,
  });

  beforeAll(async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");
    ({ prisma } = await import("@/lib/db"));
    svc = await import("@/lib/services/findings");

    await prisma.$executeRawUnsafe(
      `TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
       scan_jobs, cloud_resources, cloud_accounts, security_rules, memberships, users, organizations
       RESTART IDENTITY CASCADE`,
    );

    const mkOrg = async (name: string) => {
      const org = await prisma.organization.create({ data: { name } });
      const acc = await prisma.cloudAccount.create({
        data: { organizationId: org.id, displayName: name, externalAccountRef: `ref-${name}`, mode: "SIMULATED" },
      });
      const res = await prisma.cloudResource.create({
        data: {
          organizationId: org.id, cloudAccountId: acc.id, resourceType: "AWS::S3::Bucket",
          resourceKey: `bucket-${name}`, region: "us-east-1", configJson: {}, fingerprint: `fp-${name}`, lastSeenAt: new Date(),
        },
      });
      return { org: org.id, acc: acc.id, res: res.id };
    };
    const mkFinding = (o: { org: string; acc: string; res: string }, fp: string, severity: "CRITICAL" | "LOW",
      status: "OPEN" | "RESOLVED", evidence: object = {}) =>
      prisma.finding.create({
        data: {
          organizationId: o.org, cloudAccountId: o.acc, resourceId: o.res, ruleKey: "S3_PUBLIC_ACCESS_BLOCKED",
          ruleVersion: 1, fingerprint: fp, title: `Finding ${fp}`, severity, status, evidenceJson: evidence,
          remediation: "Fix it.", firstSeenAt: new Date(), lastSeenAt: new Date(),
        },
      });

    const a = await mkOrg("OrgA");
    const b = await mkOrg("OrgB");
    orgA = a.org; orgB = b.org;
    critA = (await mkFinding(a, "a-crit", "CRITICAL", "OPEN", { apiKey: "SHOULD-NOT-LEAK", BlockPublicAcls: false })).id;
    resolvedA = (await mkFinding(a, "a-low", "LOW", "RESOLVED")).id;
    findingB = (await mkFinding(b, "b-crit", "CRITICAL", "OPEN")).id;
    await prisma.findingHistory.create({ data: { findingId: critA, toStatus: "OPEN", note: "Detected by scan." } });

    devId = (await prisma.user.create({ data: { email: "dev@t.co", name: "Dev" } })).id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("lists only the caller's organization (active by default)", async () => {
    const r = await svc.listFindings(ctx(orgA, "VIEWER"), {});
    expect(r.items.map((i) => i.id)).toEqual([critA]); // resolved one is hidden by default
    expect(r.total).toBe(1);
  });

  it("status ALL includes resolved, still never the other organization", async () => {
    const r = await svc.listFindings(ctx(orgA, "VIEWER"), { status: "ALL" });
    expect(r.items.map((i) => i.id).sort()).toEqual([critA, resolvedA].sort());
    expect(r.items.some((i) => i.id === findingB)).toBe(false);
  });

  it("sorts critical first and filters by severity and search text", async () => {
    const all = await svc.listFindings(ctx(orgA, "VIEWER"), { status: "ALL" });
    expect(all.items[0].severity).toBe("CRITICAL");
    expect((await svc.listFindings(ctx(orgA, "VIEWER"), { status: "ALL", severity: "LOW" })).items.map((i) => i.id)).toEqual([resolvedA]);
    expect((await svc.listFindings(ctx(orgA, "VIEWER"), { q: "bucket-orga" })).total).toBe(1);
    expect((await svc.listFindings(ctx(orgA, "VIEWER"), { q: "bucket-orgb" })).total).toBe(0);
  });

  it("rejects an oversized page size", async () => {
    await expect(svc.listFindings(ctx(orgA, "VIEWER"), { pageSize: "1000" })).rejects.toBeTruthy();
  });

  it("org A cannot open org B's finding; a foreign id looks like a missing id", async () => {
    const foreign = await svc.getFinding(ctx(orgA, "OWNER"), findingB).catch((e) => e);
    const missing = await svc.getFinding(ctx(orgA, "OWNER"), "nope").catch((e) => e);
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(foreign.message).toBe(missing.message);
  });

  it("finding detail includes history and redacts secrets in evidence", async () => {
    const f = await svc.getFinding(ctx(orgA, "VIEWER"), critA);
    expect(f.history).toHaveLength(1);
    expect(f.history[0].by).toBe("CloudSentinel scan");
    expect(JSON.stringify(f)).not.toContain("SHOULD-NOT-LEAK");
    expect(f.remediation).toBe("Fix it.");
  });

  it("a developer only sees findings assigned to them", async () => {
    const dev = ctx(orgA, "DEVELOPER", devId);
    expect((await svc.listFindings(dev, { status: "ALL" })).total).toBe(0);
    await expect(svc.getFinding(dev, critA)).rejects.toMatchObject({ status: 404 });

    await prisma.remediationTask.create({ data: { organizationId: orgA, findingId: critA, assigneeId: devId } });
    const after = await svc.listFindings(dev, { status: "ALL" });
    expect(after.items.map((i) => i.id)).toEqual([critA]);
    expect((await svc.getFinding(dev, critA)).id).toBe(critA);
  });

  it("dashboard summary counts only the caller's organization", async () => {
    const s = await svc.getDashboardSummary(ctx(orgA, "VIEWER"));
    expect(s.counts.find((c) => c.severity === "CRITICAL")?.count).toBe(1);
    expect(s.resolved).toBe(1);
    expect(s.topRisks.map((t) => t.id)).toEqual([critA]);
    expect(s.resources).toBe(1);
  });

  it("developer's dashboard hides inventory numbers", async () => {
    const s = await svc.getDashboardSummary(ctx(orgA, "DEVELOPER", devId));
    expect(s.resources).toBeNull();
    expect(s.recentScans).toEqual([]);
  });
});

describe.skipIf(!enabled)("analytics (database)", () => {
  it("builds a trend and top rules from real rows, scoped to the organization", async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");
    const { prisma } = await import("@/lib/db");
    const { getAnalytics } = await import("@/lib/services/analytics");

    const org = await prisma.organization.findFirstOrThrow({ where: { name: "OrgA" } });
    const a = await getAnalytics({ userId: "u-x", organizationId: org.id, role: "VIEWER" });
    expect(a.trend.dates).toHaveLength(30);
    expect(a.trend.series.CRITICAL.at(-1)).toBe(1); // the one open critical finding of OrgA
    expect(a.topRules.map((r) => r.ruleKey)).toEqual(["S3_PUBLIC_ACCESS_BLOCKED"]);

    const other = await prisma.organization.findFirstOrThrow({ where: { name: "OrgB" } });
    const b = await getAnalytics({ userId: "u-x", organizationId: other.id, role: "VIEWER" });
    expect(b.topRules[0].count).toBe(1);
    await prisma.$disconnect();
  });
});
