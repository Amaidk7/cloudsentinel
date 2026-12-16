# CloudSentinel

**A defensive Cloud Security Posture Management (CSPM) platform.** CloudSentinel inventories (simulated) AWS
resources, checks them against versioned security rules, records findings with evidence, tracks who is fixing
what, and **verifies each fix with a re-scan**.

> A portfolio and learning project. It is **not** a certified security product and not a substitute for a
> professional security assessment. All data in the demo is synthetic: no AWS account, no paid service and no
> real credential is needed or used.

![Overview dashboard](docs/screenshots/01-overview.png)

## What it does

| Area | Features |
|---|---|
| Inventory | S3, IAM, EC2 security groups, EBS and RDS configuration from a Moto-simulated AWS account |
| Detection | 15 deterministic, explainable rules ([catalogue](docs/rules.md)); missing data is `UNKNOWN`, never a silent `PASS` |
| Findings | One row per (account, resource, rule) via a stable fingerprint: repeated scans never duplicate; full history |
| Workflow | Assign, acknowledge, comment, accept risk (owner/admin, with reason and expiry), mark fixed, **verify by re-scan** |
| Scanning | Background Python worker, Redis queue, retries with backoff, partial results, cancel, quick (incremental) scans |
| Multi-tenant | Organizations, 5 roles, tenant-scoped queries, cross-tenant negative tests |
| Audit | Append-only audit log (enforced by a database trigger) |
| Analytics | 30-day trend, average time to fix, most common issues |

## Tech stack (all free and open source)

Next.js 16 (App Router) + TypeScript + Tailwind CSS 4 · Auth.js · Prisma 7 + PostgreSQL 17 · Redis 7 ·
Python 3.11+ (boto3, Moto, psycopg) · Vitest · pytest · Playwright · Docker Compose · GitHub Actions.

## Architecture

```mermaid
flowchart LR
  B[Browser] --> W["Next.js web app<br/>UI, auth, REST API"]
  W -->|"create scan (QUEUED)"| P[(PostgreSQL<br/>source of truth)]
  W -->|"LPUSH scan id"| R[(Redis queue)]
  R -->|"BLMOVE"| K["Python worker"]
  K -->|"claim, progress, results"| P
  K --> S["Moto simulator<br/>(fake AWS)"]
  K --> E["Rule engine<br/>15 pure rules"]
```

More diagrams (scan sequence, finding lifecycle, data model): [docs/architecture/architecture.md](docs/architecture/architecture.md).
Design decisions: [docs/adr/](docs/adr/).

## Quick start

### 0. Prerequisites

Git, **Node.js 22+**, **Python 3.11+**, **Docker** (Docker Desktop or Docker Engine with Compose), 8 GB RAM recommended.
Docker Desktop has its own licence terms for some organizations: check if they apply to you.

### 1. Ports

CloudSentinel uses unusual ports so it does not clash with your other projects:

| Service | Port |
|---|---|
| Web app | 3417 |
| PostgreSQL | 54173 |
| Redis | 63791 |

Check they are free: `python scripts/check_ports.py`

### 2. Start PostgreSQL and Redis

```bash
docker compose up -d
docker compose ps        # both should be "running"
```

### 3. Web app (terminal 1)

```bash
cd apps/web
npm install
cp ../../.env.example .env        # Windows: copy ..\..\.env.example .env
```

Edit `.env` and set `AUTH_SECRET` to a random value:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Create the tables, generate the database client, add demo data, start the app:

```bash
npx prisma migrate deploy
npx prisma generate
npm run db:seed
npm run dev                        # http://localhost:3417
```

`apps/web/package.json` must contain these scripts (merge them into the ones Next.js generated):

```json
"scripts": {
  "dev": "next dev -p 3417",
  "build": "next build",
  "start": "next start -p 3417",
  "lint": "eslint",
  "test": "vitest run",
  "test:db:setup": "node scripts/setup-test-db.mjs",
  "db:seed": "prisma db seed",
  "e2e": "playwright test",
  "screenshots": "playwright test -c playwright.screenshots.config.ts"
}
```

### 4. Worker (terminal 2)

```bash
cd apps/scanner
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m cloudsentinel.worker
```

### 5. Try it

Open http://localhost:3417 and sign in (fake password for every demo user: `demo-password-123`):

| User | Role | Organization |
|---|---|---|
| `demo@cloudsentinel.local` | Owner | Demo Organization |
| `analyst@cloudsentinel.local` | Analyst | Demo Organization |
| `viewer@cloudsentinel.local` | Viewer | Demo Organization |
| `other@cloudsentinel.local` | Owner | Other Company (a different tenant) |

**Never run the seed against a public database:** the password above is public knowledge.

Then: **Cloud accounts → Start scan** → open a finding → **Assign** → **Apply fix in demo cloud** →
**I fixed this** → **Re-scan to verify** → the finding becomes *Resolved*.
Full walkthrough: [docs/demo/demo-script.md](docs/demo/demo-script.md).

`infra/seed/demo_inventory.json` (synthetic data) is committed. To regenerate it:
`cd apps/scanner && python scripts/export_inventory.py`.

## Project structure

```
apps/web/            Next.js app: src/app (pages, API), src/lib (services, auth, permissions), prisma/, tests/
apps/scanner/        Python: cloudsentinel/{rules,adapters,inventory,findings,worker}, scripts/, tests/
infra/seed/          synthetic demo inventory
docs/                architecture, threat model, API, ADRs, demo script, benchmarks
scripts/             check_ports.py, check_project.py
docker-compose.yml   PostgreSQL + Redis for local development
```

## Testing

```bash
cd apps/scanner && pytest                         # rules, worker pipeline, queue, fixes (no services needed)
cd apps/web && npm run test                       # permissions, validation, trend (+ database tests, see below)
cd apps/web && npm run test:db:setup && npm run test   # also runs cross-tenant / workflow tests on cloudsentinel_test
cd apps/web && npm run e2e                        # browser tests; needs web app + worker + seed running
python scripts/check_project.py                   # repository health (secrets, ports, docs, rules)
```

Database tests use a **separate** `cloudsentinel_test` database and refuse to run on any other.
CI (`.github/workflows/ci.yml`) runs the Python and web tests on every push.

## Security

Summary (details and tests: [docs/threat-model/threat-model.md](docs/threat-model/threat-model.md)):

- **Tenant isolation:** the organization and role are read from the database on every request, never from the
  browser. Every query filters by organization. Another tenant's id returns the same 404 as a missing id.
- **RBAC:** 5 roles, server-side checks in services; pure permission matrix with tests.
- **Sessions and CSRF:** Auth.js (HttpOnly, SameSite cookies, 8 h), same-origin check on mutating API calls.
- **Input:** Zod validation, body size limit, bounded page sizes. Rate limits on login, signup, scan creation and the API.
- **No secrets in logs or audit:** key-based redaction, structured allow-listed worker logs, error *types* only.
- **Audit log is append-only** at the database level.
- **No automatic remediation:** CloudSentinel never changes a cloud. The "demo fix" only edits the simulator.
- **Fake credentials only:** the simulator forces dummy AWS credentials, so real keys can never be used by mistake.

## API

REST endpoints with a uniform error format `{ "error": { "code", "message", "requestId" } }`.
Reference: [docs/api/api.md](docs/api/api.md).

## Performance

`python scripts/benchmark.py --mode db --resources 1000 --workers 3` writes `docs/benchmarks/latest.md`.
Numbers describe your machine and synthetic data. They are not production capacity claims.

## Documentation

[Architecture](docs/architecture/architecture.md) · [Threat model](docs/threat-model/threat-model.md) ·
[API](docs/api/api.md) · [Rules](docs/rules.md) · [Decisions (ADRs)](docs/adr/) ·
[Demo script](docs/demo/demo-script.md) · [Hosting](docs/hosting.md) ·
[Interview prep](docs/interview-prep.md) · [Acceptance checklist](docs/acceptance-checklist.md)

## Limitations

- Simulated AWS only. A real, read-only AWS adapter (STS assume-role, external id) is designed but **not built**.
- 15 starter rules: not a compliance benchmark (not CIS, not complete AWS coverage).
- Moto is not a full AWS clone; coverage depends on the API calls used.
- No MFA for CloudSentinel users; JWT sessions cannot be revoked individually (role changes still apply immediately).
- No PostgreSQL row-level security (tenant isolation is enforced in application code and tested).
- Rate limiting is in-memory (one server process). Redis-based limiting is needed for several instances.
- One scan at a time per worker process; scale with more processes.
- A full always-on public deployment (database + Redis + Python worker) is not free: see [docs/hosting.md](docs/hosting.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| `port is already allocated` | Run `python scripts/check_ports.py`, change the port in `docker-compose.yml`, `.env` and `package.json` |
| Scan stays "Waiting for worker" | The worker is not running: `python -m cloudsentinel.worker` in `apps/scanner` |
| `Cannot find module '@/generated/prisma/client'` | Run `npx prisma generate` in `apps/web` |
| "Could not reach the database" | `docker compose up -d`, then check `docker compose ps` |
| `DATABASE_URL is not set` (worker) | The worker reads `apps/web/.env`; make sure it exists |
| Login always fails | Run `npm run db:seed`; check `AUTH_SECRET` is set in `.env` |
| `Cannot read infra/seed/demo_inventory.json` | `cd apps/scanner && python scripts/export_inventory.py` |
| Database tests skipped | Set `TEST_DATABASE_URL` in `.env`, then `npm run test:db:setup` |
| Redis down | Scans are still saved as QUEUED; the worker re-queues them when Redis is back |
| A page shows a Suspense / Cache Components error | Pages read data after `await io()` (from `next/cache`); do not use `export const dynamic` |

## Licence

MIT, see [LICENSE](LICENSE). Security contact and scope: [SECURITY.md](SECURITY.md).
