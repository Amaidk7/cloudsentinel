# 0006. No automatic remediation

**Status:** accepted

**Context.** Changing a customer's cloud automatically can cause outages and widens the attack surface.

**Decision.** CloudSentinel is read-only. People fix problems themselves; a re-scan verifies the fix. The demo's
"Apply fix in demo cloud" button changes only the simulator.

**Consequences.** Safer, simpler permissions. Any future automated fix needs preview, approval and rollback.
