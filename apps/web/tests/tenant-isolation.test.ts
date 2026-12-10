// Needs the separate test database:  npm run test:db:setup  (see README)
// Skipped automatically when TEST_DATABASE_URL is not set.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)("tenant isolation and RBAC (database)", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let svc: {
    listCloudAccounts: typeof import("@/lib/services/accounts").listCloudAccounts;
    createDemoAccount: typeof import("@/lib/services/accounts").createDemoAccount;
    listResources: typeof import("@/lib/services/resources").listResources;
    addMember: typeof import("@/lib/services/members").addMember;
    getCurrentOrganization: typeof import("@/lib/services/organizations").getCurrentOrganization;
  };

  let orgA = "", orgB = "", accountA = "", accountB = "", actorId = "";
  // audit_logs.actor_id has a foreign key to users, so the acting user must really exist
  const ctx = (organizationId: string, role: AuthContext["role"], userId = actorId): AuthContext => ({
    userId, organizationId, role,
  });

  beforeAll(async () => {
    const dbPath = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname;
    if (!dbPath.endsWith("_test")) throw new Error("Refusing to run: DATABASE_URL is not a *_test database.");

    ({ prisma } = await import("@/lib/db"));
    svc = {
      ...(await import("@/lib/services/accounts")),
      ...(await import("@/lib/services/resources")),
      ...(await import("@/lib/services/members")),
      ...(await import("@/lib/services/organizations")),
    };

    await prisma.$executeRawUnsafe(
      `TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
       scan_jobs, cloud_resources, cloud_accounts, security_rules, memberships, users, organizations
       RESTART IDENTITY CASCADE`,
    );

    actorId = (await prisma.user.create({ data: { email: "actor@t.co", name: "Actor" } })).id;

    const mk = async (name: string, bucket: string) => {
      const org = await prisma.organization.create({ data: { name } });
      const acc = await prisma.cloudAccount.create({
        data: { organizationId: org.id, displayName: `${name} account`, externalAccountRef: `ref-${name}`, mode: "SIMULATED" },
      });
      await prisma.cloudResource.create({
        data: {
          organizationId: org.id, cloudAccountId: acc.id, resourceType: "AWS::S3::Bucket",
          resourceKey: bucket, region: "us-east-1", configJson: {}, fingerprint: `fp-${bucket}`, lastSeenAt: new Date(),
        },
      });
      return { org: org.id, acc: acc.id };
    };
    const a = await mk("OrgA", "bucket-of-a");
    const b = await mk("OrgB", "bucket-of-b");
    [orgA, accountA, orgB, accountB] = [a.org, a.acc, b.org, b.acc];
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("lists only the caller's own cloud accounts", async () => {
    const list = await svc.listCloudAccounts(ctx(orgA, "VIEWER"));
    expect(list.map((x) => x.id)).toEqual([accountA]);
  });

  it("returns only own resources", async () => {
    const res = await svc.listResources(ctx(orgA, "VIEWER"), accountA, {});
    expect(res.items.map((i) => i.key)).toEqual(["bucket-of-a"]);
  });

  it("org A cannot read org B's resources by guessing the account id", async () => {
    await expect(svc.listResources(ctx(orgA, "OWNER"), accountB, {})).rejects.toMatchObject({ status: 404 });
  });

  it("a foreign id and a non-existent id look identical (no existence leak)", async () => {
    const foreign = await svc.listResources(ctx(orgA, "OWNER"), accountB, {}).catch((e) => e);
    const missing = await svc.listResources(ctx(orgA, "OWNER"), "does-not-exist", {}).catch((e) => e);
    expect(foreign.status).toBe(missing.status);
    expect(foreign.message).toBe(missing.message);
  });

  it("getCurrentOrganization returns only the caller's organization", async () => {
    const org = await svc.getCurrentOrganization(ctx(orgA, "ANALYST"));
    expect(org.id).toBe(orgA);
  });

  it("viewer cannot create accounts or add members (403)", async () => {
    await expect(svc.createDemoAccount(ctx(orgA, "VIEWER"))).rejects.toMatchObject({ status: 403 });
    await expect(
      svc.addMember(ctx(orgA, "VIEWER"), { name: "X", email: "x@t.co", password: "long-enough-pw", role: "VIEWER" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("developer cannot see inventory (403)", async () => {
    await expect(svc.listResources(ctx(orgA, "DEVELOPER"), accountA, {})).rejects.toMatchObject({ status: 403 });
  });

  it("admin cannot create an owner; owner can", async () => {
    const input = { name: "Boss", email: "boss@t.co", password: "long-enough-pw", role: "OWNER" };
    await expect(svc.addMember(ctx(orgA, "ADMIN"), input)).rejects.toMatchObject({ status: 403 });
    const created = await svc.addMember(ctx(orgA, "OWNER"), input);
    expect(created.role).toBe("OWNER");
  });

  it("duplicate email is a 409", async () => {
    await expect(
      svc.addMember(ctx(orgA, "OWNER"), { name: "Dup", email: "boss@t.co", password: "long-enough-pw", role: "VIEWER" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("member creation is audited and the audit row holds no password", async () => {
    await svc.addMember(ctx(orgA, "OWNER"), {
      name: "Aud", email: "aud@t.co", password: "super-secret-pw-123", role: "ANALYST",
    });
    const row = await prisma.auditLog.findFirst({ where: { organizationId: orgA, action: "member.added" }, orderBy: { createdAt: "desc" } });
    expect(row).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain("super-secret-pw-123");
    // and nothing leaked into the other tenant's audit trail
    expect(await prisma.auditLog.count({ where: { organizationId: orgB } })).toBe(0);
  });
});
