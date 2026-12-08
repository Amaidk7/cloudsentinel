"""Turn provider-specific data into the normalized resource shape the rules expect."""
from __future__ import annotations

import hashlib
import json
from typing import Any, Optional


def config_fingerprint(config: dict) -> str:
    """Hash of the security-relevant configuration.

    Same config -> same hash (keys are sorted). If the hash changes between scans,
    the resource changed and must be re-evaluated (incremental scanning, Stage 8).
    """
    canonical = json.dumps(config, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def tags_to_dict(tag_list: Optional[list[dict[str, Any]]]) -> dict[str, str]:
    """AWS returns tags as [{"Key": "a", "Value": "b"}]; we store {"a": "b"}."""
    return {t["Key"]: t.get("Value", "") for t in (tag_list or []) if "Key" in t}


def make_resource(*, rtype: str, key: str, region: str, config: dict,
                  tags: Optional[dict[str, str]] = None) -> dict:
    return {
        "type": rtype,
        "key": key,
        "region": region,
        "config": config,
        "tags": tags or {},
        "fingerprint": config_fingerprint(config),
    }
