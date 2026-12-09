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
                     last_seen_at = EXCLUDED.last_seen_at"""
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
