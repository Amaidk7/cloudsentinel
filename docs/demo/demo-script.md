# Demo script (about 4 minutes)

Goal of the video: show one complete, honest story: **find a problem, assign it, fix it, and have a scan prove the fix.**

## Before recording

1. `docker compose up -d`, `npm run db:seed`, worker running, `npm run dev`.
2. In **Settings → Demo cloud**, reset the simulator so the demo starts from the risky state.
3. Browser window about 1440×900, zoom 100%, close unrelated tabs and notifications.
4. Free screen recorders: OBS Studio (all systems), Xbox Game Bar (`Win + G`, Windows), QuickTime (Mac).
5. Do a dry run once. Keep each step slow enough to read.

## Walkthrough

| Time | Show | Say |
|---|---|---|
| 0:00 | Login page, sign in as `demo@cloudsentinel.local` | "CloudSentinel checks cloud configuration for security mistakes. Everything here is simulated AWS data." |
| 0:20 | Cloud accounts | "This is a demo AWS account with fake S3, IAM, network, disk and database resources." |
| 0:30 | Click **Start scan**, show the progress page | "The web app only queues the scan. A separate Python worker runs it, so the page never freezes." |
| 0:55 | Overview | "15 rules found these problems, grouped by severity. The most dangerous ones are listed first." |
| 1:15 | Findings → open *S3 public access is not fully blocked* | "Every finding has evidence, a plain explanation and a safe way to fix it. CloudSentinel never changes your cloud." |
| 1:45 | Assign to Ana Analyst | "I assign it to a person. This is recorded in the history and the audit log." |
| 2:05 | **Apply fix in demo cloud**, then **I fixed this** | "In real life you fix the bucket in AWS. Here I fix the simulator. The finding is **not** resolved yet: a claim is not proof." |
| 2:30 | **Re-scan to verify**, wait for completion | "Now the scanner checks again." |
| 2:50 | Open the finding: *A scan verified that this is fixed*, show History | "Resolved by evidence, not by a button. The history shows every step." |
| 3:10 | Audit log | "Every sensitive action is recorded, and the database refuses to edit or delete these rows." |
| 3:25 | Sign out, sign in as `other@cloudsentinel.local`, open Inventory | "A different organization sees only its own data. Guessing another organization's ids returns 'not found'." |
| 3:50 | Terminal: `pytest` and `npm run test` passing | "Rules, the worker, permissions and cross-tenant access are all covered by automated tests." |

## Screenshots for the README

Run `npm run screenshots` in `apps/web` (needs data from a scan). Files go to `docs/screenshots/`. Commit them.
