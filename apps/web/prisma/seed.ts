// Local-development seed. Creates TWO organizations so you can verify tenant isolation by hand.
//
// All users share one FAKE password, for local development only:  demo-password-123
// Never use this seed against a real or public database.
//
// Safe to run many times: everything is upserted.
import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const DEV_PASSWORD = "demo-password-123";

type Role = "OWNER" | "ADMIN" | "ANALYST" | "DEVELOPER" | "VIEWER";

interface SeedResource {
  type: string;
  key: string;
  region: string;
  config: Record<string, unknown>;
  tags: Record<string, string>;
  fingerprint: string;
}

async function ensureOrg(name: string) {
  return (
    (await prisma.organization.findFirst({ where: { name } })) ??
    (await prisma.organization.create({ data: { name } }))
  );
}

async function ensureMember(orgId: string, email: string, name: string, role: Role, passwordHash: string) {
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, name, passwordHash },
  });
  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: orgId, userId: user.id } },
    update: { role },
    create: { organizationId: orgId, userId: user.id, role },
  });
}

async function ensureAccount(orgId: string, displayName: string, ref: string) {
  return (
    (await prisma.cloudAccount.findFirst({ where: { organizationId: orgId, externalAccountRef: ref } })) ??
    (await prisma.cloudAccount.create({
      data: { organizationId: orgId, provider: "aws", displayName, externalAccountRef: ref, mode: "SIMULATED" },
    }))
  );
}

async function upsertResources(orgId: string, accountId: string, resources: SeedResource[]) {
  const now = new Date();
  for (const r of resources) {
    const data = {
      region: r.region,
      configJson: r.config as Prisma.InputJsonValue,
      tagsJson: r.tags as Prisma.InputJsonValue,
      fingerprint: r.fingerprint,
      lastSeenAt: now,
    };
    await prisma.cloudResource.upsert({
      where: {
        cloudAccountId_resourceType_resourceKey: {
          cloudAccountId: accountId, resourceType: r.type, resourceKey: r.key,
        },
      },
      update: data,
      create: { ...data, organizationId: orgId, cloudAccountId: accountId, resourceType: r.type, resourceKey: r.key },
    });
  }
}

async function main() {
  const file = path.resolve(process.cwd(), "../../infra/seed/demo_inventory.json");
  let inventory: { accountRef: string; resources: SeedResource[] };
  try {
    inventory = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error("Cannot read infra/seed/demo_inventory.json. Run `python scripts/export_inventory.py` in apps/scanner first.");
  }

  const passwordHash = await hashPassword(DEV_PASSWORD);

  // Organization A: Demo Organization (3 roles + full demo inventory)
  const demo = await ensureOrg("Demo Organization");
  await ensureMember(demo.id, "demo@cloudsentinel.local", "Demo Owner", "OWNER", passwordHash);
  await ensureMember(demo.id, "analyst@cloudsentinel.local", "Ana Analyst", "ANALYST", passwordHash);
  await ensureMember(demo.id, "viewer@cloudsentinel.local", "Vik Viewer", "VIEWER", passwordHash);
  const demoAccount = await ensureAccount(demo.id, "Demo Production", inventory.accountRef);
  await upsertResources(demo.id, demoAccount.id, inventory.resources);

  // Organization B: a different tenant with ONE secret-looking resource
  const other = await ensureOrg("Other Company");
  await ensureMember(other.id, "other@cloudsentinel.local", "Other Owner", "OWNER", passwordHash);
  const otherAccount = await ensureAccount(other.id, "Other Company Prod", "demo-999999999999");
  await upsertResources(other.id, otherAccount.id, [
    {
      type: "AWS::S3::Bucket", key: "other-company-secret-bucket", region: "us-east-1",
      config: {}, tags: { owner: "other-company" }, fingerprint: "seed-other-company-1",
    },
  ]);

  console.log("Seed complete. Sign in with (password for all: demo-password-123):");
  console.log("  demo@cloudsentinel.local     OWNER   in Demo Organization");
  console.log("  analyst@cloudsentinel.local  ANALYST in Demo Organization");
  console.log("  viewer@cloudsentinel.local   VIEWER  in Demo Organization");
  console.log("  other@cloudsentinel.local    OWNER   in Other Company  (should NOT see Demo data)");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
