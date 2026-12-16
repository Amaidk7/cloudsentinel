# 0005. Tenant isolation in application code, verified by tests

**Status:** accepted

**Context.** The worst bug for a multi-tenant security product is showing one customer's data to another.

**Decision.** The organization and role are read from the database for every request (never trusted from the
client). Services take an `AuthContext` and filter every query by `organization_id`. Foreign ids return the same
404 as missing ids. Negative tests exist for every service and one browser test.

**Consequences.** Simple and explicit, easy to test. It relies on discipline in every query, so PostgreSQL
row-level security is listed as a possible defence-in-depth layer (not built).
