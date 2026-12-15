"""PostgreSQL access for the worker (raw SQL on the tables Prisma created).

Prisma owns the schema and migrations; this file only reads/writes rows.
Notes:
 * Prisma generates ids in the app (cuid), not in the database, so we make our own ids.
 * Prisma stores DateTime as timestamp WITHOUT time zone in UTC, so every write uses
   (now() AT TIME ZONE 'utc').
"""
from __future__ import annotations

import uuid
from typing import Any, Optional

import psycopg
from psycopg.types.json import Jsonb

from ..findings.reconcile import ExistingFinding, FindingChange
from ..findings.fingerprint import finding_fingerprint
from ..findings.redact import redact
from .models import Account, ScanJobRow

UTC_NOW = "(now() AT TIME ZONE 'utc')"


class PgStore:
    def __init__(self, dsn: str):
        self._dsn = dsn
        self._conn: Optional[psycopg.Connection] = None

    @property
    def conn(self) -> psycopg.Connection:
        if self._conn is None or self._conn.closed:
            self._conn = psycopg.connect(self._dsn, autocommit=True, options="-c timezone=UTC")
        return self._conn

    # ---------- JobStore ----------
    def claim(self, scan_id: str) -> Optional[ScanJobRow]:
        row = self.conn.execute(
            f"""UPDATE scan_jobs
                   SET status = 'RUNNING'::"ScanStatus",
                       started_at = COALESCE(started_at, {UTC_NOW}),
                       heartbeat_at = {UTC_NOW},
                       attempts = attempts + 1,
                       progress = 5,
                       error_summary = NULL
                 WHERE id = %s AND status = 'QUEUED'::"ScanStatus"
             RETURNING id, organization_id, cloud_account_id, region, scan_mode, attempts""",
            (scan_id,),
        ).fetchone()
        return ScanJobRow(*row) if row else None

    def get_account(self, organization_id: str, account_id: str) -> Optional[Account]:
        row = self.conn.execute(
            """SELECT id, organization_id, display_name, external_account_ref, mode::text, provider
                 FROM cloud_accounts WHERE id = %s AND organization_id = %s""",
            (account_id, organization_id),
        ).fetchone()
        return Account(*row) if row else None

    def set_progress(self, scan_id: str, progress: int) -> None:
        self.conn.execute(
            f"""UPDATE scan_jobs SET progress = %s, heartbeat_at = {UTC_NOW}
                 WHERE id = %s AND status = 'RUNNING'::"ScanStatus" """,
            (progress, scan_id),
        )

    def add_event(self, scan_id: str, key: str, payload: dict[str, Any]) -> None:
        self.conn.execute(
            "INSERT INTO scan_events (id, scan_job_id, event_key, payload_json) VALUES (%s, %s, %s, %s)",
            (uuid.uuid4().hex, scan_id, key, Jsonb(payload)),
        )

    def is_cancel_requested(self, scan_id: str) -> bool:
        row = self.conn.execute("SELECT cancel_requested FROM scan_jobs WHERE id = %s", (scan_id,)).fetchone()
        return bool(row and row[0])

    def save_resources(self, organization_id: str, account_id: str, resources: list[dict]) -> int:
        """Upsert: a repeated scan UPDATES resources, it never duplicates them."""
        sql = f"""INSERT INTO cloud_resources
                    (id, organization_id, cloud_account_id, resource_type, resource_key, region,
                     config_json, tags_json, fingerprint, last_seen_at)
                  VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, {UTC_NOW})
                  ON CONFLICT (cloud_account_id, resource_type, resource_key) DO UPDATE SET
                     region = EXCLUDED.region,
                     config_json = EXCLUDED.config_json,
                     tags_json = EXCLUDED.tags_json,
                     fingerprint = EXCLUDED.fingerprint,
                     last_seen_at = EXCLUDED.last_seen_at,
                     missing_since = NULL"""
        rows = [
            (uuid.uuid4().hex, organization_id, account_id, r["type"], r["key"], r["region"],
             Jsonb(r["config"]), Jsonb(r.get("tags", {})), r["fingerprint"])
            for r in resources
        ]
        with self.conn.transaction():  # all-or-nothing batch
            with self.conn.cursor() as cur:
                cur.executemany(sql, rows)
        return len(rows)

    def finish(self, scan_id: str, status: str, *, progress: Optional[int] = None,
               resources_seen: int = 0, error_summary: Optional[str] = None) -> None:
        self.conn.execute(
            f"""UPDATE scan_jobs
                   SET status = %s::"ScanStatus",
                       progress = COALESCE(%s, progress),
                       resources_seen = %s,
                       error_summary = %s,
                       finished_at = {UTC_NOW}
                 WHERE id = %s""",
            (status, progress, resources_seen, error_summary, scan_id),
        )

    def requeue_for_retry(self, scan_id: str, error_summary: str) -> None:
        self.conn.execute(
            """UPDATE scan_jobs SET status = 'QUEUED'::"ScanStatus", error_summary = %s, heartbeat_at = NULL
                WHERE id = %s AND status = 'RUNNING'::"ScanStatus" """,
            (error_summary, scan_id),
        )

    # ---------- reconciliation (rebuild Redis state from the database) ----------
    def reap_stale_running(self, max_attempts: int, stale_seconds: int) -> list[tuple[str, str]]:
        """RUNNING jobs whose worker stopped sending heartbeats -> QUEUED again, or FAILED."""
        rows = self.conn.execute(
            f"""UPDATE scan_jobs
                   SET status = (CASE WHEN attempts < %s THEN 'QUEUED' ELSE 'FAILED' END)::"ScanStatus",
                       error_summary = 'Worker stopped responding.',
                       finished_at = CASE WHEN attempts < %s THEN NULL ELSE {UTC_NOW} END
                 WHERE status = 'RUNNING'::"ScanStatus"
                   AND heartbeat_at < ({UTC_NOW} - make_interval(secs => %s))
             RETURNING id, status::text""",
            (max_attempts, max_attempts, float(stale_seconds)),
        ).fetchall()
        return [(r[0], r[1]) for r in rows]

    def old_queued_ids(self, older_than_seconds: int) -> list[str]:
        rows = self.conn.execute(
            f"""SELECT id FROM scan_jobs
                 WHERE status = 'QUEUED'::"ScanStatus"
                   AND created_at < ({UTC_NOW} - make_interval(secs => %s))""",
            (float(older_than_seconds),),
        ).fetchall()
        return [r[0] for r in rows]

    # ---------- incremental scans / missing resources ----------
    def load_evaluated_fingerprints(self, account_id: str) -> dict[tuple[str, str], str]:
        """The configuration each resource had when we LAST FINISHED evaluating it."""
        rows = self.conn.execute(
            """SELECT resource_type, resource_key, evaluated_fingerprint FROM cloud_resources
                WHERE cloud_account_id = %s AND evaluated_fingerprint IS NOT NULL""",
            (account_id,),
        ).fetchall()
        return {(r[0], r[1]): r[2] for r in rows}

    def mark_missing_resources(self, organization_id: str, account_id: str,
                               seen: list[tuple[str, str]]) -> dict[str, int]:
        """Call ONLY after a complete inventory. Resources not seen are marked missing, and their
        open findings are resolved (the thing no longer exists)."""
        if not seen:
            return {"missing": 0, "findings_resolved": 0}  # never treat "nothing came back" as "all deleted"
        keys = [f"{t}|{k}" for t, k in seen]
        resolved = 0
        with self.conn.transaction():
            rows = self.conn.execute(
                f"""UPDATE cloud_resources SET missing_since = {UTC_NOW}
                     WHERE cloud_account_id = %s AND missing_since IS NULL
                       AND NOT ((resource_type || '|' || resource_key) = ANY(%s))
                 RETURNING id""",
                (account_id, keys),
            ).fetchall()
            missing_ids = [r[0] for r in rows]
            if missing_ids:
                closed = self.conn.execute(
                    f"""WITH old AS (
                           SELECT id, status FROM findings
                            WHERE cloud_account_id = %s AND resource_id = ANY(%s)
                              AND status IN ('OPEN'::"FindingStatus", 'ACKNOWLEDGED'::"FindingStatus",
                                             'IN_PROGRESS'::"FindingStatus", 'REOPENED'::"FindingStatus",
                                             'ACCEPTED_RISK'::"FindingStatus")
                             FOR UPDATE)
                        UPDATE findings f
                           SET status = 'RESOLVED'::"FindingStatus", resolved_at = {UTC_NOW}, last_seen_at = {UTC_NOW}
                          FROM old WHERE f.id = old.id
                        RETURNING f.id, old.status::text, f.rule_key, f.severity::text""",
                    (account_id, missing_ids),
                ).fetchall()
                for fid, old_status, rule_key, severity in closed:
                    self._history(fid, old_status, "RESOLVED",
                                  "The resource no longer exists (confirmed by a complete inventory).")
                    self._audit(organization_id, "finding.resolved", fid,
                                {"rule_key": rule_key, "severity": severity, "reason": "resource_missing"})
                    self.conn.execute(
                        """UPDATE remediation_tasks SET status = 'DONE'::"TaskStatus"
                            WHERE finding_id = %s AND status <> 'DONE'::"TaskStatus" """, (fid,))
                resolved = len(closed)
        return {"missing": len(missing_ids), "findings_resolved": resolved}

    # ---------- findings ----------
    def load_simulator_fixes(self, account_id: str) -> list[tuple[str, str]]:
        rows = self.conn.execute(
            "SELECT rule_key, resource_key FROM simulator_fixes WHERE cloud_account_id = %s", (account_id,)
        ).fetchall()
        return [(r[0], r[1]) for r in rows]


    
    def migrate_simulator_resource_keys(
        self,
        account_id: str,
        provider: str,
        external_ref: str,
        resources: list[dict],
    ) -> int:
        """Migrate legacy simulated security-group IDs to stable demo keys."""
        migrated = 0

        with self.conn.transaction():
            for resource in resources:
                if resource["type"] != "AWS::EC2::SecurityGroup":
                    continue

                group_name = resource.get("config", {}).get("GroupName")
                new_key = resource["key"]

                if not group_name or not new_key.startswith("demo-sg:"):
                    continue

                old_rows = self.conn.execute(
                    """SELECT id, resource_key
                       FROM cloud_resources
                       WHERE cloud_account_id = %s
                         AND resource_type = %s
                         AND resource_key <> %s
                         AND config_json->>'GroupName' = %s""",
                    (account_id, resource["type"], new_key, group_name),
                ).fetchall()

                for resource_id, old_key in old_rows:
                    collision = self.conn.execute(
                        """SELECT id FROM cloud_resources
                           WHERE cloud_account_id = %s
                             AND resource_type = %s
                             AND resource_key = %s""",
                        (account_id, resource["type"], new_key),
                    ).fetchone()

                    if collision:
                        continue

                    self.conn.execute(
                        """UPDATE cloud_resources
                           SET resource_key = %s
                           WHERE id = %s""",
                        (new_key, resource_id),
                    )

                    findings = self.conn.execute(
                        """SELECT id, rule_key FROM findings
                           WHERE resource_id = %s""",
                        (resource_id,),
                    ).fetchall()

                    for finding_id, rule_key in findings:
                        new_fingerprint = finding_fingerprint(
                            provider,
                            external_ref,
                            resource["type"],
                            new_key,
                            rule_key,
                        )
                        self.conn.execute(
                            """UPDATE findings SET fingerprint = %s
                               WHERE id = %s""",
                            (new_fingerprint, finding_id),
                        )

                    self.conn.execute(
                        """UPDATE simulator_fixes
                           SET resource_key = %s
                           WHERE cloud_account_id = %s
                             AND resource_key = %s""",
                        (new_key, account_id, old_key),
                    )

                    migrated += 1

        return migrated


    def expire_accepted_risks(self, organization_id: str, account_id: str) -> int:
        """Accepted risks with a passed expiry date go back to OPEN (and are visible again)."""
        with self.conn.transaction():
            rows = self.conn.execute(
                f"""UPDATE findings SET status = 'OPEN'::"FindingStatus", accepted_until = NULL
                     WHERE organization_id = %s AND cloud_account_id = %s
                       AND status = 'ACCEPTED_RISK'::"FindingStatus"
                       AND accepted_until IS NOT NULL AND accepted_until < {UTC_NOW}
                 RETURNING id, rule_key, severity::text""",
                (organization_id, account_id),
            ).fetchall()
            for fid, rule_key, severity in rows:
                self._history(fid, "ACCEPTED_RISK", "OPEN", "The risk acceptance expired.")
                self._audit(organization_id, "finding.acceptance_expired", fid,
                            {"rule_key": rule_key, "severity": severity})
        return len(rows)

    def resource_ids(self, account_id: str) -> dict[tuple[str, str], str]:
        rows = self.conn.execute(
            "SELECT resource_type, resource_key, id FROM cloud_resources WHERE cloud_account_id = %s",
            (account_id,),
        ).fetchall()
        return {(r[0], r[1]): r[2] for r in rows}

    def load_findings(self, organization_id: str, account_id: str) -> dict[str, ExistingFinding]:
        rows = self.conn.execute(
            """SELECT fingerprint, id, status::text FROM findings
                WHERE organization_id = %s AND cloud_account_id = %s""",
            (organization_id, account_id),
        ).fetchall()
        return {r[0]: ExistingFinding(id=r[1], status=r[2]) for r in rows}

    def _history(self, finding_id: str, from_status: Optional[str], to_status: str, note: str) -> None:
        self.conn.execute(
            """INSERT INTO finding_history (id, finding_id, from_status, to_status, actor_id, note)
               VALUES (%s, %s, %s::"FindingStatus", %s::"FindingStatus", NULL, %s)""",
            (uuid.uuid4().hex, finding_id, from_status, to_status, note),
        )

    def _audit(self, organization_id: str, action: str, finding_id: str, metadata: dict) -> None:
        self.conn.execute(
            """INSERT INTO audit_logs (id, organization_id, actor_id, action, target_type, target_id, metadata_json)
               VALUES (%s, %s, NULL, %s, 'finding', %s, %s)""",
            (uuid.uuid4().hex, organization_id, action, finding_id, Jsonb(redact(metadata))),
        )

    def apply_finding_changes(self, organization_id: str, account_id: str, scan_id: str,
                              changes: list[FindingChange], evaluated_resource_ids: list[str],
                              unchanged_resource_ids: list[str]) -> dict[str, int]:
        """Everything in ONE transaction: if anything fails, nothing is half-written.

        History and audit rows are written only when a row really changed state
        (guarded UPDATEs), so a retried job cannot create duplicate history.
        """
        counts = {"created": 0, "reopened": 0, "resolved": 0, "touched": 0}
        with self.conn.transaction():
            for ch in changes:
                evidence = Jsonb(redact(ch.evidence))
                meta = {"rule_key": ch.rule_key, "severity": ch.severity,
                        "resource_key": ch.resource_key, "scan_id": scan_id}

                if ch.kind == "create":
                    fid = uuid.uuid4().hex
                    self.conn.execute(
                        f"""INSERT INTO findings
                              (id, organization_id, cloud_account_id, resource_id, rule_key, rule_version,
                               fingerprint, title, severity, status, evidence_json, remediation,
                               recurrence_count, first_seen_at, last_seen_at)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::"Severity", 'OPEN'::"FindingStatus",
                                    %s, %s, 0, {UTC_NOW}, {UTC_NOW})""",
                        (fid, organization_id, account_id, ch.resource_id, ch.rule_key, ch.rule_version,
                         ch.fingerprint, ch.title, ch.severity, evidence, ch.remediation),
                    )
                    self._history(fid, None, "OPEN", ch.note)
                    self._audit(organization_id, "finding.opened", fid, meta)
                    counts["created"] += 1

                elif ch.kind == "reopen":
                    cur = self.conn.execute(
                        f"""UPDATE findings
                               SET status = 'REOPENED'::"FindingStatus", recurrence_count = recurrence_count + 1,
                                   resolved_at = NULL, last_seen_at = {UTC_NOW}, severity = %s::"Severity",
                                   rule_version = %s, evidence_json = %s, remediation = %s
                             WHERE id = %s AND status = 'RESOLVED'::"FindingStatus" """,
                        (ch.severity, ch.rule_version, evidence, ch.remediation, ch.finding_id),
                    )
                    if cur.rowcount == 1:
                        self._history(ch.finding_id, "RESOLVED", "REOPENED", ch.note)
                        self._audit(organization_id, "finding.reopened", ch.finding_id, meta)
                        counts["reopened"] += 1

                elif ch.kind == "resolve":
                    cur = self.conn.execute(
                        f"""UPDATE findings
                               SET status = 'RESOLVED'::"FindingStatus", resolved_at = {UTC_NOW},
                                   last_seen_at = {UTC_NOW}
                             WHERE id = %s AND status IN ('OPEN'::"FindingStatus", 'ACKNOWLEDGED'::"FindingStatus",
                                                          'IN_PROGRESS'::"FindingStatus", 'REOPENED'::"FindingStatus")""",
                        (ch.finding_id,),
                    )
                    if cur.rowcount == 1:
                        self._history(ch.finding_id, ch.from_status, "RESOLVED", ch.note)
                        self._audit(organization_id, "finding.resolved", ch.finding_id, meta)
                        self.conn.execute(
                            """UPDATE remediation_tasks SET status = 'DONE'::"TaskStatus"
                                WHERE finding_id = %s AND status <> 'DONE'::"TaskStatus" """,
                            (ch.finding_id,),
                        )
                        counts["resolved"] += 1

                elif ch.kind == "touch":
                    self.conn.execute(
                        f"""UPDATE findings
                               SET last_seen_at = {UTC_NOW}, severity = %s::"Severity", rule_version = %s,
                                   evidence_json = %s, remediation = %s
                             WHERE id = %s""",
                        (ch.severity, ch.rule_version, evidence, ch.remediation, ch.finding_id),
                    )
                    # A fix was submitted but this scan still sees the problem: not verified.
                    cur = self.conn.execute(
                        """UPDATE remediation_tasks SET status = 'IN_PROGRESS'::"TaskStatus"
                            WHERE finding_id = %s AND status = 'DONE'::"TaskStatus" """,
                        (ch.finding_id,),
                    )
                    if cur.rowcount == 1:
                        self._history(ch.finding_id, ch.from_status, ch.from_status,
                                      "Re-scan: the issue is still present, so the fix was not verified.")
                        self._audit(organization_id, "finding.fix_not_verified", ch.finding_id, meta)
                    counts["touched"] += 1

            # Same transaction as the findings: if anything above fails, these are NOT recorded,
            # so the next incremental scan evaluates the resources again (no lost findings).
            if evaluated_resource_ids:
                self.conn.execute(
                    "UPDATE cloud_resources SET evaluated_fingerprint = fingerprint WHERE id = ANY(%s)",
                    (evaluated_resource_ids,),
                )
            if unchanged_resource_ids:
                self.conn.execute(
                    f"""UPDATE findings SET last_seen_at = {UTC_NOW}
                         WHERE cloud_account_id = %s AND resource_id = ANY(%s)
                           AND status <> 'RESOLVED'::"FindingStatus" """,
                    (account_id, unchanged_resource_ids),
                )
        return counts
