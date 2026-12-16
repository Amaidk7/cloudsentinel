# 0003. Moto as the simulated cloud

**Status:** accepted

**Context.** The project must run for free and be repeatable, without creating billable AWS resources.

**Decision.** Use Moto to mock the AWS APIs that boto3 calls. Keep the provider behind an adapter interface.
Force dummy credentials so real keys can never be used. A real read-only adapter is a later, optional step.

**Consequences.** Deterministic demos and tests. Moto does not cover every AWS feature, so each boto3 call the
scanner makes must be checked against the installed Moto version. Simulated "fixes" are stored separately and
applied to the inventory because Moto state is rebuilt on every scan.
