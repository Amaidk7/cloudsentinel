# 0004. One finding per fingerprint

**Status:** accepted

**Context.** Repeated scans must not create duplicate findings, and a problem that comes back should be visible
as a recurrence.

**Decision.** `fingerprint = SHA256(provider | account | resource type | resource key | rule key)`, unique per
account. A scan updates the existing row. A resolved finding that fails again is **reopened** (recurrence counter
+1) instead of creating a second row. Only a scan can resolve or reopen; people cannot resolve by hand.

**Consequences.** Clean history per problem. Changing a rule key changes the identity, so rule keys are stable
and rule *versions* are stored on the finding.
