# Architecture

CloudSentinel is a **modular monolith** (one Next.js application) plus a **separately runnable Python worker**.
Long-running scans never run inside a web request. See the [decision records](../adr/) for the reasons.

## Components

```mermaid
flowchart LR
  subgraph Browser
    UI[Pages and forms]
  end
  subgraph Web["Next.js web app (port 3417)"]
    A[Auth.js sessions]
    S["Services<br/>(permission + tenant checks)"]
    API[REST route handlers]
  end
  subgraph Data
    PG[(PostgreSQL 54173<br/>source of truth)]
    RD[(Redis 63791<br/>queue only)]
  end
  subgraph Worker["Python worker"]
    RUN[Scan pipeline]
    SIM["Moto simulator"]
    ENG["Rule engine"]
  end
  UI --> API
  UI --> A
  API --> S
  S --> PG
  S -->|LPUSH| RD
  RD -->|BLMOVE| RUN
  RUN --> SIM
  RUN --> ENG
  RUN --> PG
```

| Component | Responsibility | Must not |
|---|---|---|
| Web app | Pages, auth, validation, authorization, queries | Run a scan inside a request |
| PostgreSQL | Durable records, constraints, transactions | Act as the job queue |
| Redis | Carries scan ids, delayed retries, dead letters | Be the only copy of anything |
| Worker | Claim jobs, inventory, evaluate rules, write findings | Skip the tenant check |
| Rule engine | Pure functions: configuration in, PASS/FAIL/UNKNOWN out | Call the network or the database |

## What happens when you click "Start scan"

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web app
  participant P as PostgreSQL
  participant R as Redis
  participant K as Worker
  U->>W: POST /api/cloud-accounts/:id/scans
  W->>W: authenticate, check role, validate input
  W->>P: insert scan (QUEUED) + audit row (one transaction)
  W->>R: LPUSH scan id
  W-->>U: 202 Accepted {scanId}
  K->>R: BLMOVE queue to processing
  K->>P: atomic claim: QUEUED to RUNNING
  K->>K: read simulated cloud, save resources
  K->>K: evaluate rules, plan finding changes
  K->>P: one transaction: findings, history, audit
  K->>P: finish: SUCCEEDED, PARTIAL or FAILED
  U->>W: poll GET /api/scans/:id (progress bar)
```

If Redis is down when the scan is requested, the scan is still saved as `QUEUED`; the worker's reconcile step
re-queues old queued scans and scans whose worker stopped sending heartbeats.

## Finding lifecycle

People move findings forward; **only a scan can resolve or reopen one**.

```mermaid
stateDiagram-v2
  [*] --> OPEN: scan fails a rule
  OPEN --> ACKNOWLEDGED: person
  OPEN --> IN_PROGRESS: person
  ACKNOWLEDGED --> IN_PROGRESS: person
  REOPENED --> ACKNOWLEDGED: person
  REOPENED --> IN_PROGRESS: person
  OPEN --> ACCEPTED_RISK: owner/admin + reason
  ACKNOWLEDGED --> ACCEPTED_RISK: owner/admin + reason
  IN_PROGRESS --> ACCEPTED_RISK: owner/admin + reason
  REOPENED --> ACCEPTED_RISK: owner/admin + reason
  ACCEPTED_RISK --> OPEN: withdrawn or expired
  OPEN --> RESOLVED: scan sees the rule pass
  ACKNOWLEDGED --> RESOLVED: scan sees the rule pass
  IN_PROGRESS --> RESOLVED: scan sees the rule pass
  REOPENED --> RESOLVED: scan sees the rule pass
  RESOLVED --> REOPENED: scan fails the rule again
```

Also: when a *complete* inventory no longer contains a resource, its open findings are resolved with the note
"the resource no longer exists". A partial scan never does this.

## Data model (core tables)

```mermaid
erDiagram
  organizations ||--o{ memberships : has
  users ||--o{ memberships : joins
  organizations ||--o{ cloud_accounts : owns
  cloud_accounts ||--o{ cloud_resources : contains
  cloud_accounts ||--o{ scan_jobs : "scanned by"
  scan_jobs ||--o{ scan_events : logs
  cloud_resources ||--o{ findings : "has"
  findings ||--o{ finding_history : records
  findings ||--o| remediation_tasks : "assigned as"
  findings ||--o{ comments : discusses
  organizations ||--o{ audit_logs : "append-only"
```

Every tenant-owned table carries `organization_id`. A finding's identity is
`SHA256(provider | account | resource type | resource key | rule key)`, unique per account, so a repeated scan
updates the same row and a recurrence *reopens* it (with a recurrence counter).

## Reliability patterns

| Pattern | Where |
|---|---|
| Idempotent claim (`UPDATE ... WHERE status = 'QUEUED'`) | `worker/store.py: claim` |
| Bounded retries with exponential backoff and jitter, dead-letter list | `worker/runner.py`, `worker/queue.py` |
| Partial results; never mark missing on an incomplete inventory | `worker/runner.py` |
| One transaction per batch: findings + history + audit + "evaluated" marker | `worker/store.py: apply_finding_changes` |
| Stale-job reaper and Redis rebuild from the database | `worker/main.py: reconcile` |
| Incremental scans compare against the last *finished* evaluation | `evaluated_fingerprint` column |
