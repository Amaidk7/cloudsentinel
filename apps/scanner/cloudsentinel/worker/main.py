"""The worker process: pulls scan ids from Redis and runs them.

Start it (from apps/scanner, virtual env active):   python -m cloudsentinel.worker
Stop it with Ctrl+C.
"""
from __future__ import annotations

import signal
import time
from pathlib import Path

import psycopg
import redis

from .config import Config, load_config
from .jlog import log
from .queue import ScanQueue
from .runner import run_scan
from .simulator import load_simulated_inventory
from .store import PgStore

_stop = False


def _handle_signal(_signum, _frame):
    global _stop
    _stop = True


def _load_env() -> None:
    from dotenv import load_dotenv

    env_file = Path(__file__).resolve().parents[3] / "web" / ".env"  # apps/web/.env
    if env_file.exists():
        load_dotenv(env_file)


def reconcile(store: PgStore, queue: ScanQueue, cfg: Config) -> None:
    """The database is the truth; make Redis agree with it."""
    for scan_id, new_status in store.reap_stale_running(cfg.max_attempts, cfg.stale_run_seconds):
        log("stale_scan_reaped", scan_id=scan_id, status=new_status)
        if new_status == "QUEUED":
            queue.enqueue(scan_id)
    for scan_id in store.old_queued_ids(cfg.queued_grace_seconds):
        queue.enqueue(scan_id)  # e.g. Redis was down when the scan was requested
        log("queued_scan_requeued", scan_id=scan_id)


def main() -> int:
    _load_env()
    cfg = load_config()
    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    store = PgStore(cfg.database_url)
    queue = ScanQueue(redis.Redis.from_url(cfg.redis_url, decode_responses=True))
    log("worker_started")

    last_reconcile = 0.0
    while not _stop:
        try:
            if time.monotonic() - last_reconcile >= cfg.reconcile_seconds or last_reconcile == 0.0:
                if last_reconcile == 0.0:
                    log("recovered_processing", count=queue.recover_processing())
                reconcile(store, queue, cfg)
                last_reconcile = time.monotonic()
            queue.promote_due()

            scan_id = queue.reserve(timeout=2)
            if not scan_id:
                continue

            result = run_scan(
                store, scan_id,
                inventory_loader=load_simulated_inventory,
                max_attempts=cfg.max_attempts,
            )
            if result.action == "retry":
                queue.schedule_retry(scan_id, result.retry_delay)
            elif result.action == "dead":
                queue.dead_letter(scan_id, result.reason)
            queue.ack(scan_id)

        except (redis.exceptions.RedisError, psycopg.OperationalError) as exc:
            # Redis or PostgreSQL is unavailable: wait and try again. Nothing is lost,
            # because jobs live in PostgreSQL and are re-queued by reconcile().
            log("dependency_unavailable", error_type=type(exc).__name__)
            time.sleep(3)
        except Exception as exc:  # a bug must not kill the worker; the id stays in PROCESSING
            log("unexpected_error", error_type=type(exc).__name__)
            time.sleep(1)

    log("worker_stopped")
    return 0
