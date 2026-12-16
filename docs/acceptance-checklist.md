# Final acceptance checklist

Tick each item yourself. "How to verify" is a command or a place to look. Run `python scripts/check_project.py`
first: it checks the static items automatically.

| ☐ | Requirement | How to verify |
|---|---|---|
| ☐ | Project runs locally from documented commands | Follow the README Quick start on a clean clone |
| ☐ | All required services are free and open source and run locally | `docker-compose.yml`, `requirements.txt`, `package.json` |
| ☐ | No AWS resource or paid API is needed for the main demo | The demo uses Moto with dummy credentials |
| ☐ | Demo account and synthetic resources are clearly labelled | "Simulated · demo data" badge on Cloud accounts and Inventory |
| ☐ | At least 15 tested deterministic rules | `python scripts/check_project.py` and `docs/rules.md` |
| ☐ | Scanner and worker run separately from the Next.js app | Two terminals: `npm run dev` and `python -m cloudsentinel.worker` |
| ☐ | Scan jobs have durable states, bounded retries and failure handling | `test_runner.py`; stop the worker during a scan and restart it |
| ☐ | Fingerprints prevent duplicate active findings | `test_reconcile.py`; scan twice, the finding count does not change |
| ☐ | Resolution requires verification | Mark a fix, see it stay unresolved until the re-scan |
| ☐ | Organization authorization is enforced server-side | `npm run test` with `TEST_DATABASE_URL` set |
| ☐ | Cross-tenant negative tests pass | `tenant-isolation.test.ts`, e2e `02-access-control` |
| ☐ | Secrets are not committed or logged | `python scripts/check_project.py`; `.env` is git-ignored |
| ☐ | Audit trail captures sensitive state transitions | Audit log page; `audit.test.ts` (append-only trigger) |
| ☐ | Unit, integration and E2E tests pass | `pytest`, `npm run test`, `npm run e2e` |
| ☐ | README has setup, architecture, threat model, API docs and screenshots | README + `docs/`; run `npm run screenshots` and commit the images |
| ☐ | Demo video shows an end-to-end scan and remediation verification | Record following `docs/demo/demo-script.md` and link it in the README |

## Not part of this MVP (do not claim them)

Real AWS connection, CIS or other compliance coverage, MFA, PostgreSQL row-level security, a public always-on deployment.
