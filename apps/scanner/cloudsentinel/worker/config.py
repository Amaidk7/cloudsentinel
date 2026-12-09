from __future__ import annotations

import os
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit


def clean_database_url(url: str) -> str:
    """Prisma URLs may carry options (?schema=public) that psycopg rejects. Drop the query."""
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))


@dataclass(frozen=True)
class Config:
    database_url: str
    redis_url: str
    max_attempts: int = 3
    reconcile_seconds: int = 30
    stale_run_seconds: int = 90
    queued_grace_seconds: int = 120


def load_config() -> Config:
    db = os.environ.get("DATABASE_URL")
    if not db:
        raise SystemExit("DATABASE_URL is not set. Copy .env.example to apps/web/.env first.")
    return Config(
        database_url=clean_database_url(db),
        redis_url=os.environ.get("REDIS_URL", "redis://localhost:63791"),
        max_attempts=int(os.environ.get("SCAN_MAX_ATTEMPTS", "3")),
        reconcile_seconds=int(os.environ.get("WORKER_RECONCILE_SECONDS", "30")),
        stale_run_seconds=int(os.environ.get("STALE_RUN_SECONDS", "90")),
    )
