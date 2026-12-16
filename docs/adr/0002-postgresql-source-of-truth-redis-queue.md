# 0002. PostgreSQL is the source of truth, Redis only carries scan ids

**Status:** accepted

**Context.** A queue can lose messages (restart, eviction). Findings and scan state must never be lost.

**Decision.** Scan state lives in PostgreSQL. Redis holds only ids: waiting, processing, delayed retries, dead letters.
The worker claims a job with an atomic `UPDATE ... WHERE status = 'QUEUED'`, and a reconcile loop rebuilds the
queue from the database (stale `RUNNING` jobs, old `QUEUED` jobs).

**Consequences.** Duplicate or lost queue messages are harmless. If Redis is down, scans are still accepted.
The cost is a little extra database work and a reconcile loop to maintain.
