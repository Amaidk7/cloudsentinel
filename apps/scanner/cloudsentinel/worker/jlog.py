"""Structured JSON logs. Only allow-listed, non-secret fields are ever printed."""
from __future__ import annotations

import json
import sys
import time

ALLOWED = {"scan_id", "organization_id", "attempt", "status", "progress", "delay", "count", "reason", "error_type"}


def log(event: str, **fields) -> None:
    safe = {k: v for k, v in fields.items() if k in ALLOWED}
    record = {"ts": round(time.time(), 3), "component": "worker", "event": event, **safe}
    print(json.dumps(record), file=sys.stdout, flush=True)
