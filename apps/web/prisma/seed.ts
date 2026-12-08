// Loads the synthetic inventory (made by the Python scanner) into PostgreSQL.
// Safe to run many times: resources are upserted, never duplicated.
import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

interface InventoryFile {
  accountRef: string;
  region: string;
  resources: {
    type: string;
    key: string;
    region: string;
    config: Record<string, unknown>;
    tags: Record<string, string>;
    fingerprint: string;
  }[];
}

async function main() {
  const file = path.resolve(process.cwd(), "../../infra/seed/demo_inventory.json");
  let inventory: InventoryFile;
  try {
    inventory = JSON.parse(readFileSync(file, "utf8")) as InventoryFile;
  } catch {
    throw new Error(
      "Cannot read infra/seed/demo_inventory.json. Run `python scripts/export_inventory.py` in apps/scanner first.",
    );
  }

  const org =
    (await prisma.organization.findFirst({ where: { name: "Demo Organization" } })) ??
    (await prisma.organization.create({ data: { name: "Demo Organization" } }));

  const user = await prisma.user.upsert({
    where: { email: "demo@cloudsentinel.local" },
    update: {},
    create: { email: "demo@cloudsentinel.local", name: "Demo Owner" },
  });

  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    update: {},
    create: { organizationId: org.id, userId: user.id, role: "OWNER" },
  });

  const account =
    (await prisma.cloudAccount.findFirst({
      where: { organizationId: org.id, externalAccountRef: inventory.accountRef },
    })) ??
    (await prisma.cloudAccount.create({
      data: {
        organizationId: org.id,
        provider: "aws",
        displayName: "Demo Production",
        externalAccountRef: inventory.accountRef,
        mode: "SIMULATED",
      },
    }));

  const now = new Date();
  for (const r of inventory.resources) {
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
          cloudAccountId: account.id,
          resourceType: r.type,
          resourceKey: r.key,
        },
      },
      update: data,
      create: {
        ...data,
        organizationId: org.id,
        cloudAccountId: account.id,
        resourceType: r.type,
        resourceKey: r.key,
      },
    });
  }
  console.log(`Seeded ${inventory.resources.length} resources into "${account.displayName}".`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
