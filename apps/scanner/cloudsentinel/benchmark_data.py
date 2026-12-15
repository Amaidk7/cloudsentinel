"""Synthetic data and small helpers for the performance benchmark. All data is made up."""
from __future__ import annotations

import random
from typing import Any

from .inventory.normalize import make_resource
from .rules import FAIL, REGISTRY
from .simulator_fixes import apply_fixes

REGION = "us-east-1"
OFF = dict.fromkeys(("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"), False)
ON = dict.fromkeys(OFF, True)

# (resource type, share of the total)
MIX = [
    ("AWS::S3::Bucket", 0.30),
    ("AWS::EC2::SecurityGroup", 0.30),
    ("AWS::EC2::Volume", 0.20),
    ("AWS::RDS::DBInstance", 0.10),
    ("AWS::IAM::Policy", 0.09),
    ("AWS::IAM::User", 0.01),
]


def _config(rtype: str, risky: bool) -> dict[str, Any]:
    if rtype == "AWS::S3::Bucket":
        return {
            "PublicAccessBlockConfiguration": OFF if risky else ON,
            "ServerSideEncryptionConfiguration": None if risky else {"Rules": [{"x": 1}]},
            "Versioning": {} if risky else {"Status": "Enabled"},
            "Logging": {} if risky else {"TargetBucket": "logs"},
        }
    if rtype == "AWS::EC2::SecurityGroup":
        cidr = "0.0.0.0/0" if risky else "10.0.0.0/8"
        return {"IpPermissions": [{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [{"CidrIp": cidr}]}]}
    if rtype == "AWS::EC2::Volume":
        return {"Encrypted": not risky, "Size": 8, "VolumeType": "gp3"}
    if rtype == "AWS::RDS::DBInstance":
        return {"StorageEncrypted": not risky, "PubliclyAccessible": risky, "BackupRetentionPeriod": 1 if risky else 7}
    if rtype == "AWS::IAM::Policy":
        stmt = {"Effect": "Allow", "Action": "*", "Resource": "*"} if risky else \
               {"Effect": "Allow", "Action": ["s3:GetObject"], "Resource": "arn:aws:s3:::bucket/*"}
        return {"PolicyDocument": {"Statement": [stmt]}}
    return {"MFAEnabled": not risky}  # AWS::IAM::User


def generate_resources(n: int, *, seed: int = 7, risky_share: float = 0.35) -> list[dict]:
    """Exactly `n` deterministic resources. The same seed always gives the same list."""
    rnd = random.Random(seed)
    counts = [int(n * share) for _, share in MIX]
    counts[0] += n - sum(counts)  # rounding remainder goes to buckets
    out = []
    for (rtype, _), count in zip(MIX, counts):
        for i in range(count):
            risky = rnd.random() < risky_share
            key = f"bench-{rtype.split('::')[-1].lower()}-{seed}-{i:05d}"
            out.append(make_resource(rtype=rtype, key=key, region=REGION, config=_config(rtype, risky)))
    return out


def mutate(resources: list[dict], fraction: float, *, seed: int = 11) -> list[dict]:
    """Fix a random `fraction` of the resources (their fingerprints change). Models 'a little changed'."""
    rnd = random.Random(seed)
    picked = rnd.sample(range(len(resources)), int(len(resources) * fraction))
    fixes = []
    for i in picked:
        res = resources[i]
        for rule in REGISTRY.values():
            if rule.resource_type == res["type"] and rule.evaluate(res).outcome == FAIL:
                fixes.append((rule.key, res["key"]))
    return apply_fixes(resources, fixes)


def summarize_phase(rows: list[dict], wall_seconds: float) -> dict[str, Any]:
    """rows: one dict per scan: status, wait_s, run_s, resources, rss_mb (may be None)."""
    ok = [r for r in rows if r["status"] in ("SUCCEEDED", "PARTIAL")]
    total_resources = sum(r["resources"] for r in ok)
    rss = [r["rss_mb"] for r in rows if r.get("rss_mb") is not None]
    return {
        "scans": len(rows),
        "failures": len(rows) - len(ok),
        "wall_s": round(wall_seconds, 2),
        "avg_run_s": round(sum(r["run_s"] for r in ok) / len(ok), 2) if ok else None,
        "max_run_s": round(max(r["run_s"] for r in ok), 2) if ok else None,
        "avg_wait_s": round(sum(r["wait_s"] for r in rows) / len(rows), 2) if rows else None,
        "resources_per_s": round(total_resources / wall_seconds, 1) if wall_seconds > 0 else None,
        "peak_rss_mb": round(max(rss), 1) if rss else None,
    }
