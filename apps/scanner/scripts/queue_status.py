"""Show how many scans are waiting in Redis.   python scripts/queue_status.py"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import redis  # noqa: E402

from cloudsentinel.worker.queue import ScanQueue  # noqa: E402

url = os.environ.get("REDIS_URL", "redis://localhost:63791")
print(ScanQueue(redis.Redis.from_url(url, decode_responses=True)).sizes())
