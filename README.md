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
