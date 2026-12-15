# CloudSentinel

A defensive Cloud Security Posture Management (CSPM) learning project. It scans
**simulated** AWS data, finds misconfigurations with versioned rules, and tracks fixes.
No AWS account and no paid service is needed.

## Ports used (chosen to avoid clashes)

| Service    | Port  |
|------------|-------|
| Web app    | 3417  |
| PostgreSQL | 54173 |
| Redis      | 63791 |

Check they are free: `python scripts/check_ports.py`

## Quick start

```bash
# 1. infrastructure
docker compose up -d

# 2. scanner tests (Python)
cd apps/scanner
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
python scripts/demo_scan.py

# 3. web app
cd ../web
cp ../../.env.example .env
npx prisma migrate dev --name init
npm run dev        # http://localhost:3417

# 4. Stage 3: fake AWS inventory
cd ../scanner && python scripts/export_inventory.py
cd ../web && npx prisma migrate dev --name add_resource_tags && npm run db:seed
```

## Stages

1. Setup, Docker, database schema, UI shell  (this commit set)
2. Scanner rules, fingerprints, risk score, lifecycle (15 rules, tested)
3. Moto adapter + demo fixtures + inventory
4. Auth, organizations, RBAC, tenant isolation
5. Scan API, Redis queue, Python worker
6. Findings persistence and dedup
7. Remediation, comments, verified resolve
8. Audit logs, retries, partial/incremental scans
9. Dashboard analytics, Playwright E2E, load test
10. Docs, screenshots, demo video

Everything here is synthetic demo data. Not a certified security product.

## Stage 4: login, roles, tenant isolation

```bash
cd apps/web
npm install next-auth@beta bcryptjs zod
npm install -D vitest
npm run db:seed          # creates 2 organizations + 4 demo users
npm run test             # fast tests (no database needed)
npm run test:db:setup    # creates cloudsentinel_test and migrates it
npm run test             # now also runs the cross-tenant tests
```

Demo users (password for all: `demo-password-123`, fake, local only):
`demo@` OWNER, `analyst@` ANALYST, `viewer@` VIEWER (Demo Organization) and `other@` OWNER (Other Company),
all `@cloudsentinel.local`.

## Stage 5: scans, Redis queue and the Python worker

Open **three** terminals:

```bash
# 1) infrastructure (once)       docker compose up -d
# 2) web app        (apps/web)   npm run dev
# 3) worker         (apps/scanner, virtual env active)
pip install -r requirements.txt
python -m cloudsentinel.worker
```

Then in the browser: Cloud accounts -> **Start scan**. Watch the progress page.
Peek into Redis: `python scripts/queue_status.py` (in apps/scanner).

## Stage 6: findings

```bash
cd apps/web
npx prisma migrate dev --name finding_remediation_text
```
Restart the worker, run a scan, open **Findings** and **Overview**.

Experiment: in `apps/scanner/cloudsentinel/demo_fixtures.py` change the four `False` values of
`demo-customer-records` public access block to `True`, restart the worker, scan again -> the finding
becomes **Resolved**. Change them back and scan -> it becomes **Reopened** (same row, history grows).

## Stage 7: remediation workflow

```bash
cd apps/web
npx prisma migrate dev --name remediation_workflow
```
Restart the worker (`python -m cloudsentinel.worker`).

Walk through: Findings -> open a finding -> **Assign** (analyst) -> **Start working** ->
**Apply fix in demo cloud** + **I fixed this** (developer) -> **Re-scan to verify** -> Resolved.

## Stage 8: audit log, quick scans, hardening

1. Create the migration **without applying it**:
   ```bash
   cd apps/web
   npx prisma migrate dev --create-only --name stage8_scan_modes_and_audit
   ```
2. Open the new `prisma/migrations/<date>_stage8_scan_modes_and_audit/migration.sql`, go to the very end and
   paste the whole content of `prisma/sql/audit_append_only.sql`. Save.
3. Apply it:  `npx prisma migrate dev`
4. Re-create the test database so it gets the trigger too:
   `npm run test:db:setup` (it runs `migrate deploy`).
5. Replace `apps/web/next.config.ts` (it now adds security headers). Restart worker and web app.

CI: `.github/workflows/ci.yml` runs all tests on every push. If your GitHub token cannot push workflow files,
add the **workflow** scope to the token (or push this file via the GitHub website).

## Stage 9: analytics, end-to-end tests, performance

```bash
cd apps/web
npm install -D @playwright/test
npx playwright install chromium
```
Add to `scripts` in `apps/web/package.json`:  `"e2e": "playwright test"`

**Run the E2E tests** (needs: docker compose up, `npm run db:seed`, the worker running, test users seeded):
```bash
npm run e2e
npx playwright show-report      # pretty report with screenshots/traces if something failed
```

**Benchmark** (synthetic data, no AWS):
```bash
cd apps/scanner
python scripts/benchmark.py --mode engine --resources 1000                      # rules only, no database
python scripts/benchmark.py --mode db --resources 1000 --workers 3              # full pipeline, uses TEST_DATABASE_URL
```
The result is saved to `docs/benchmarks/latest.md`.
