# Interview preparation

Use this after you have run the project yourself. Answer from what you built and measured, not from this page.

## Questions and honest answers (with where to point in the code)

| Question | Answer | Show |
|---|---|---|
| Why a separate scanner from Next.js? | Scans are long and can be throttled. A worker prevents request timeouts and scales independently (more processes). | `apps/scanner/cloudsentinel/worker/`, ADR 0001 |
| Why PostgreSQL *and* Redis? | PostgreSQL is the truth (jobs, findings, history). Redis only carries ids. A lost Redis message is rebuilt from the database. | ADR 0002, `worker/main.py: reconcile` |
| How do you prevent duplicate findings? | A stable fingerprint, unique per account, plus guarded updates that write history only when a row really changed. | `findings/fingerprint.py`, `findings/reconcile.py`, `test_reconcile.py` |
| How do you isolate tenants? | Organization and role come from the database per request; every query filters by organization; foreign ids give the same 404; negative tests for each service. | `lib/auth/context.ts`, `tenant-isolation.test.ts`, e2e 02 |
| What if the worker crashes mid-scan? | Heartbeats + reaper put the job back in the queue; the claim is atomic; findings, history and the "evaluated" marker are written in one transaction, so nothing is half-saved. | `worker/store.py`, `test_runner.py` |
| How do you avoid false PASS results? | Missing or malformed data returns `UNKNOWN`, and `UNKNOWN` never resolves a finding. | `rules/base.py`, `test_rules.py` |
| Why can nobody mark a finding resolved by hand? | A claim is not proof. Only a passing scan resolves; this keeps the status trustworthy. | ADR 0004, `finding-lifecycle.ts` |
| What does an incremental scan skip? | Resources whose configuration fingerprint equals the last *finished* evaluation. Account-level checks always run. A full scan is forced at least weekly. | `worker/runner.py: select_for_evaluation`, `scans.ts` |
| How do you secure AWS access? | There is no real access today (simulator, dummy credentials). The design for later: customer-created read-only role, STS temporary credentials, external id, no stored keys. | `docs/threat-model` |
| Why no Kafka or Kubernetes? | Not needed at this volume. Add them only after measuring a bottleneck. | ADR 0001, benchmark |
| How do you know the scanner works? | Rule unit tests (positive, negative, missing data, malformed), Moto adapter tests, worker tests with fakes, database tests, browser E2E. | `docs/acceptance-checklist.md` |
| What would you do next? | Real read-only AWS adapter, PostgreSQL row-level security, Redis-based rate limits, MFA, more rules, a full CSP. | README "Limitations" |

## Be ready to explain a mistake you found

Good stories from this project: tests that used fake user ids broke a foreign key; an incremental scan could have
lost findings if it recorded a resource as evaluated before the findings were saved; an empty inventory must not mean
"everything was deleted". Pick one and explain how you noticed and fixed it.

## Resume bullets (fill in only what you measured and can demonstrate)

- Built **CloudSentinel**, a multi-tenant CSPM platform (Next.js, TypeScript, Python, PostgreSQL, Redis) that inventories simulated AWS resources and detects misconfigurations with **15** versioned, deterministic rules.
- Implemented asynchronous scan workers with an atomic job claim, stable finding fingerprints, bounded retries with backoff and partial-scan handling, and covered failure scenarios with automated tests.
- Designed tenant-scoped RBAC (5 roles), an append-only audit trail enforced by a database trigger, and a verify-by-re-scan remediation workflow; proved isolation with cross-tenant negative tests (unit, database and browser).
- Benchmarked on a laptop with synthetic data: **[X]** resources/s with **[N]** worker processes, quick scans **[Y]x** faster than full scans (see `docs/benchmarks/latest.md`).

**Do not claim** a throughput, number of users, percentage improvement, compliance certification or production
deployment unless you measured it and can demonstrate it. Replace the bracketed numbers with your own results or delete the sentence.
