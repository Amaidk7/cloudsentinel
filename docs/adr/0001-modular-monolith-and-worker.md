# 0001. A modular monolith plus a separate worker

**Status:** accepted

**Context.** Scans can take seconds or minutes and cloud APIs throttle. A web request must not wait for them.
The team is one person; operating many services would cost more than it gives.

**Decision.** One Next.js application (UI, auth, REST API) and one Python worker process that runs scans.
No microservices, Kafka or Kubernetes.

**Consequences.** Easy to run and debug locally. The worker scales by starting more processes. If measurements
show a bottleneck (queue lag, scan time, database write latency), partition work by account or region later.
