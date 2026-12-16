# API reference

All endpoints are JSON over HTTP and use the **browser session cookie** (sign in at `/login`). There are no API
tokens. Mutating requests (`POST`, `PATCH`) must come from the same origin as the app.

## Conventions

- **Errors:** `{ "error": { "code": "FORBIDDEN", "message": "...", "requestId": "..." } }`
- **Status codes:** 401 not signed in · 403 not allowed · 404 not found (also used for another organization's ids) ·
  409 conflicting state · 413 body too large · 422 invalid input · 429 rate limited · 202 accepted (async work)
- **Pagination:** `page` (default 1) and `pageSize` (default 10, **maximum 50**). Responses contain `items`, `page`, `pageSize`, `total`.
- **Rate limit:** 240 API calls per minute per user.
- The organization is never sent by the client. It is derived from your session and membership.

## Endpoints

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/health` | none | `{status, database}`; 503 if the database is down |
| GET | `/api/organizations/current` | signed in | Current organization and your role |
| GET | `/api/cloud-accounts` | `inventory:read` | |
| POST | `/api/cloud-accounts` | `accounts:manage` | Body `{"kind":"DEMO"}`. 201. 409 if a demo account exists |
| GET | `/api/cloud-accounts/:id/resources` | `inventory:read` | Paginated inventory (`missing: true` = no longer found) |
| POST | `/api/cloud-accounts/:id/scans` | `scans:run` | Body `{"scanMode":"FULL"\|"INCREMENTAL","region":"us-east-1"}`. **202**. An incremental request without a recent full scan becomes FULL (`upgraded: true`). 409 if a scan is already active |
| GET | `/api/scans` | `inventory:read` | Paginated |
| GET | `/api/scans/:id` | `inventory:read` | Status, progress, events |
| POST | `/api/scans/:id/cancel` | `scans:run` | Queued: cancelled at once. Running: cancel requested. 202 |
| GET | `/api/findings` | `findings:read` or `findings:read_assigned` | Filters: `status` (`ACTIVE` default, `ALL`, or one status), `severity`, `q`, `rule`, `page`, `pageSize` |
| GET | `/api/findings/:id` | same | Evidence (redacted), remediation text, history, comments, task |
| PATCH | `/api/findings/:id/status` | triage/remediate; `findings:accept_risk` for accepting | Body `{"to":"ACKNOWLEDGED"\|"IN_PROGRESS"\|"ACCEPTED_RISK"\|"OPEN","reason"?,"until"?}`. `RESOLVED` is not accepted: only scans resolve |
| POST | `/api/findings/:id/assign` | `findings:triage` | Body `{"assigneeId","dueAt"?}` (assignee must be a member) |
| POST | `/api/findings/:id/comments` | `findings:comment` | Body `{"body"}` (1 to 2000 characters). 201 |
| POST | `/api/findings/:id/mark-fixed` | `findings:remediate` | Task becomes DONE; the finding stays unresolved until a re-scan passes |
| POST | `/api/findings/:id/simulate-fix` | `findings:remediate` | Demo only: records a fix in the simulator |
| GET | `/api/remediation-tasks` | `findings:read` or `findings:read_assigned` | Developers see only their own tasks |
| GET | `/api/audit-logs` | `audit:read` | Filter `action` (for example `scan.started`) |
| GET | `/api/dashboard/summary` | `dashboard:read` | Counts per severity, top risks, recent scans |
| GET | `/api/dashboard/analytics` | `dashboard:read` | 30-day trend, top rules, average time to fix |
| * | `/api/auth/*` | | Auth.js |

## Example: start a scan

```http
POST /api/cloud-accounts/clx123/scans
Content-Type: application/json

{ "scanMode": "FULL", "region": "us-east-1" }
```
```http
HTTP/1.1 202 Accepted

{ "scanId": "clx456", "status": "QUEUED", "scanMode": "FULL", "upgraded": false }
```

## Example: a finding

```json
{
  "id": "clx789",
  "ruleKey": "S3_PUBLIC_ACCESS_BLOCKED",
  "ruleVersion": 1,
  "title": "S3 public access is not fully blocked",
  "severity": "CRITICAL",
  "status": "OPEN",
  "resource": { "type": "AWS::S3::Bucket", "key": "demo-customer-records", "region": "us-east-1" },
  "evidence": { "BlockPublicAcls": false, "IgnorePublicAcls": false, "BlockPublicPolicy": false, "RestrictPublicBuckets": false },
  "remediation": "Review the bucket policy and ACLs, then enable all four S3 Block Public Access settings where appropriate."
}
```

## Role permissions

| Permission | Owner | Admin | Analyst | Developer | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|
| dashboard:read | ✓ | ✓ | ✓ | ✓ | ✓ |
| inventory:read | ✓ | ✓ | ✓ | | ✓ |
| findings:read | ✓ | ✓ | ✓ | | ✓ |
| findings:read_assigned | | | | ✓ | |
| findings:triage (assign, acknowledge) | ✓ | ✓ | ✓ | | |
| findings:remediate (mark fixed) | ✓ | ✓ | ✓ | ✓ | |
| findings:comment | ✓ | ✓ | ✓ | ✓ | |
| findings:accept_risk | ✓ | ✓ | | | |
| scans:run | ✓ | ✓ | ✓ | | |
| accounts:manage | ✓ | ✓ | | | |
| members:manage | ✓ | ✓ | | | |
| audit:read | ✓ | ✓ | ✓ | | ✓ |
| org:manage | ✓ | | | | |

Source of truth: `apps/web/src/lib/permissions/index.ts`.
