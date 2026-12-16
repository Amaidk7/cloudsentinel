# Threat model

Scope: the CloudSentinel web app, API, worker, database and queue as shipped in this repository, running
locally against simulated data. "Tested by" names a test file in the repository.

| # | Threat | Impact | Mitigation implemented | Where | Tested by | Known gap |
|---|---|---|---|---|---|---|
| 1 | Broken tenant isolation / IDOR | One customer reads another's inventory or findings | Organization and role come from the database per request, never from the client; every query filters by `organization_id`; foreign ids return the same 404 as missing ids; worker checks the account belongs to the job's organization | `lib/auth/context.ts`, `lib/services/*`, `worker/store.py: get_account` | `tenant-isolation.test.ts`, `findings.test.ts`, `scans.test.ts`, `remediation.test.ts`, `audit.test.ts`, e2e `02-access-control` | No PostgreSQL row-level security as a second layer |
| 2 | Privilege escalation inside an organization | A viewer or developer changes data | Server-side permission matrix; role assignment rules (admins cannot create owners); only scans resolve findings | `lib/permissions`, `lib/finding-lifecycle.ts` | `permissions.test.ts`, `remediation.test.ts` | |
| 3 | Compromised session | Attacker acts as a user | HttpOnly SameSite cookies, 8 h expiry, login/signup/API rate limits, every sensitive action audited | `auth.ts`, `lib/rate-limit.ts` | `security-helpers.test.ts` | No MFA; a JWT cannot be revoked individually (role/membership are re-read each request) |
| 4 | CSRF | A malicious site triggers actions | SameSite cookies, same-origin check on mutating API calls, Next.js Server Action origin checks | `lib/http.ts` | `security-helpers.test.ts` | |
| 5 | Leaked cloud credentials | Access to a customer account | No cloud credentials are stored. The simulator forces dummy credentials | `demo_fixtures.use_fake_credentials` | | A real read-only adapter (STS role + external id) is designed, not built |
| 6 | Malicious or malformed cloud configuration | Scanner crash or wrong result | Rules return `UNKNOWN` on malformed or missing data; exceptions are caught per rule; Zod validation and size limits on API input | `rules/base.py`, `lib/validation` | `test_rules.py` (malformed input), `scans.test.ts` | |
| 7 | Queue replay or duplicate delivery | Duplicate findings or history | Atomic claim; stable fingerprints; guarded updates write history only when a row really changed | `worker/store.py` | `test_runner.py`, `test_reconcile.py` | |
| 8 | Secrets in logs, audit or API responses | Credential disclosure | Key-based redaction (audit metadata, evidence, API responses); worker logs allow-list fields; only error *types* are stored | `lib/redact.ts`, `findings/redact.py`, `worker/jlog.py` | `security-helpers.test.ts`, `test_reconcile.py`, `test_runner.py` | Redaction is key-name based |
| 9 | Tampering with history | Cover-up of actions | `audit_logs` is append-only: a database trigger rejects UPDATE and DELETE | `prisma/sql/audit_append_only.sql` | `audit.test.ts` | A database superuser can still drop the trigger |
| 10 | Unsafe auto-remediation | Production outage | CloudSentinel never changes a cloud. "Apply fix in demo cloud" edits the simulator only | `simulator_fixes.py` | `test_simulator_fixes.py` | |
| 11 | Abuse of expensive endpoints | Denial of service | Per-user API limit, scan creation limit, one active scan per account (advisory lock), bounded page sizes | `lib/api.ts`, `services/scans.ts` | `scans.test.ts` | In-memory limiter: single process only |
| 12 | Supply-chain compromise | Malicious dependency | Lock files, Dependabot, `npm audit` in CI, few dependencies | `.github/` | CI | |
| 13 | Clickjacking and content sniffing | UI redress | `X-Frame-Options`, `frame-ancestors 'none'`, `nosniff`, referrer policy | `next.config.ts` | | No full script-src CSP yet |
| 14 | Weak secret in production | Forged sessions | App refuses to start in production with a short or placeholder `AUTH_SECRET` | `auth.ts` | | |

## Out of scope

Penetration testing, exploitation, credential harvesting, malware analysis, automated changes to customer
infrastructure, and any claim of full AWS compliance coverage.

## If a real AWS adapter is added later

Use a customer-created, least-privilege, read-only IAM role assumed through STS with temporary credentials and an
**external id** (confused-deputy protection). Never ask for long-lived access keys. Show the account id, role ARN,
scope and last scan time, and provide a revoke guide. Remediation stays manual.
