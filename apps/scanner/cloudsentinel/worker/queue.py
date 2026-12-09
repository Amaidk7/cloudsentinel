"""Redis queue. PostgreSQL stays the source of truth; Redis only carries scan ids.

Lists / sets used (the web app pushes to QUEUE with LPUSH):
  cs:scan_queue       waiting scan ids
  cs:scan_processing  ids a worker has picked up (so a crash does not lose them)
  cs:scan_delayed     sorted set of ids waiting for a retry delay
  cs:scan_dead        scans that failed for good (for inspection / replay)
"""
from __future__ import annotations

import json
import time
from typing import Optional

QUEUE = "cs:scan_queue"
PROCESSING = "cs:scan_processing"
DELAYED = "cs:scan_delayed"
DEAD = "cs:scan_dead"


class ScanQueue:
    def __init__(self, redis_client):
        self.r = redis_client

    def enqueue(self, scan_id: str) -> None:
        self.r.lpush(QUEUE, scan_id)

    def reserve(self, timeout: int = 2) -> Optional[str]:
        """Take the oldest id and park it in PROCESSING (atomic). None if nothing arrives."""
        return self.r.blmove(QUEUE, PROCESSING, timeout, src="RIGHT", dest="LEFT")

    def ack(self, scan_id: str) -> None:
        self.r.lrem(PROCESSING, 1, scan_id)

    def schedule_retry(self, scan_id: str, delay: float, now: Optional[float] = None) -> None:
        self.r.zadd(DELAYED, {scan_id: (now if now is not None else time.time()) + delay})

    def promote_due(self, now: Optional[float] = None) -> int:
        moved = 0
        for scan_id in self.r.zrangebyscore(DELAYED, "-inf", now if now is not None else time.time()):
            if self.r.zrem(DELAYED, scan_id):  # only one worker wins the removal
                self.enqueue(scan_id)
                moved += 1
        return moved

    def dead_letter(self, scan_id: str, reason: str) -> None:
        self.r.lpush(DEAD, json.dumps({"scanId": scan_id, "reason": reason, "at": time.time()}))

    def recover_processing(self) -> int:
        """After a crash/restart: put parked ids back. Duplicates are harmless (DB claim is atomic)."""
        count = 0
        for scan_id in self.r.lrange(PROCESSING, 0, -1):
            self.r.lrem(PROCESSING, 1, scan_id)
            self.enqueue(scan_id)
            count += 1
        return count

    def sizes(self) -> dict[str, int]:
        return {
            "queued": self.r.llen(QUEUE),
            "processing": self.r.llen(PROCESSING),
            "delayed": self.r.zcard(DELAYED),
            "dead": self.r.llen(DEAD),
        }
