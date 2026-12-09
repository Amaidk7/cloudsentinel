// Creates the separate test database (if needed) and applies the migrations to it.
// Run:  npm run test:db:setup
import "dotenv/config";
import { spawnSync } from "node:child_process";
import pg from "pg";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error("Set TEST_DATABASE_URL in apps/web/.env first (see .env.example).");
  process.exit(1);
}
const dbName = new URL(url).pathname.slice(1);
if (!/^[a-z0-9_]+_test$/.test(dbName)) {
  console.error(`Database name "${dbName}" must be lowercase and end with _test.`);
  process.exit(1);
}

const admin = new URL(url);
admin.pathname = "/postgres";
const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
if (exists.rowCount === 0) {
  await client.query(`CREATE DATABASE "${dbName}"`);
  console.log(`Created database ${dbName}`);
}
await client.end();

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, DATABASE_URL: url },
});
process.exit(result.status ?? 1);
