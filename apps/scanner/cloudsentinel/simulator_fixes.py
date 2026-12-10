"""Demo-only: 'apply a fix' to a SIMULATED cloud.

A real cloud is fixed by a person in the AWS console. A simulated cloud is rebuilt from
fixtures on every scan, so to demonstrate fix -> re-scan -> RESOLVED we remember which
fixes were 'applied' (table simulator_fixes) and patch the normalized config after
inventory. Each function takes a config dict and returns a config that PASSES its rule.
These functions are pure and are tested against the real rules.
"""
from __future__ import annotations

import copy
from typing import Callable, Iterable

from .inventory.normalize import config_fingerprint
from .rules import REGISTRY
from .rules.network import WORLD_V4, WORLD_V6, world_exposed_ports

SAFE_CIDR = "10.0.0.0/8"
SAFE_ARN = "arn:aws:s3:::simulated-bucket/*"


def _s3_public_access(cfg: dict) -> dict:
    cfg["PublicAccessBlockConfiguration"] = dict.fromkeys(
        ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"), True)
    return cfg


def _s3_encryption(cfg: dict) -> dict:
    cfg["ServerSideEncryptionConfiguration"] = {
        "Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]}
    return cfg


def _s3_versioning(cfg: dict) -> dict:
    cfg["Versioning"] = {"Status": "Enabled"}
    return cfg


def _s3_logging(cfg: dict) -> dict:
    cfg["Logging"] = {"TargetBucket": "simulated-log-bucket"}
    return cfg


def _statements(cfg: dict) -> list[dict]:
    doc = cfg.setdefault("PolicyDocument", {})
    st = doc.get("Statement", [])
    if isinstance(st, dict):
        st = [st]
    doc["Statement"] = st
    return st


def _iam_admin(cfg: dict) -> dict:
    for s in _statements(cfg):
        actions = s.get("Action")
        resources = s.get("Resource")
        a = actions if isinstance(actions, list) else [actions]
        r = resources if isinstance(resources, list) else [resources]
        if s.get("Effect") == "Allow" and "*" in a and "*" in r:
            s["Action"] = ["s3:GetObject"]
            s["Resource"] = SAFE_ARN
    return cfg


def _iam_wildcard_resource(cfg: dict) -> dict:
    for s in _statements(cfg):
        r = s.get("Resource")
        if s.get("Effect") == "Allow" and "*" in (r if isinstance(r, list) else [r]):
            s["Resource"] = SAFE_ARN
    return cfg


def _iam_mfa(cfg: dict) -> dict:
    cfg["MFAEnabled"] = True
    return cfg


def _restrict_world(ports: list[int]) -> Callable[[dict], dict]:
    def fix(cfg: dict) -> dict:
        for perm in cfg.get("IpPermissions", []):
            if not world_exposed_ports({"IpPermissions": [perm]}, ports):
                continue
            perm["IpRanges"] = [{"CidrIp": SAFE_CIDR} if r.get("CidrIp") == WORLD_V4 else r
                                for r in perm.get("IpRanges", [])]
            perm["Ipv6Ranges"] = [r for r in perm.get("Ipv6Ranges", []) if r.get("CidrIpv6") != WORLD_V6]
        return cfg
    return fix


def _set(field: str, value) -> Callable[[dict], dict]:
    def fix(cfg: dict) -> dict:
        cfg[field] = value
        return cfg
    return fix


FIXES: dict[str, Callable[[dict], dict]] = {
    "S3_PUBLIC_ACCESS_BLOCKED": _s3_public_access,
    "S3_ENCRYPTION_ENABLED": _s3_encryption,
    "S3_VERSIONING_ENABLED": _s3_versioning,
    "S3_ACCESS_LOGGING_ENABLED": _s3_logging,
    "IAM_NO_ADMIN_WILDCARD": _iam_admin,
    "IAM_NO_WILDCARD_RESOURCE": _iam_wildcard_resource,
    "IAM_USER_MFA_ENABLED": _iam_mfa,
    "SG_NO_WORLD_SSH": _restrict_world([22]),
    "SG_NO_WORLD_RDP": _restrict_world([3389]),
    "SG_NO_WORLD_DATABASE_PORTS": _restrict_world([3306, 5432, 1433]),
    "EBS_ENCRYPTION_ENABLED": _set("Encrypted", True),
    "RDS_STORAGE_ENCRYPTED": _set("StorageEncrypted", True),
    "RDS_PUBLIC_ACCESS_DISABLED": _set("PubliclyAccessible", False),
    "RDS_BACKUP_RETENTION": _set("BackupRetentionPeriod", 7),
    "CLOUDTRAIL_ENABLED": _set("Trails", [{"Name": "simulated-trail", "IsLogging": True}]),
}


def apply_fixes(resources: list[dict], fixes: Iterable[tuple[str, str]]) -> list[dict]:
    """fixes = [(rule_key, resource_key), ...]. Returns new resources; inputs are not modified."""
    fixes = list(fixes)
    out = []
    for res in resources:
        cfg = res["config"]
        changed = False
        for rule_key, resource_key in fixes:
            rule = REGISTRY.get(rule_key)
            fix = FIXES.get(rule_key)
            if rule is None or fix is None or resource_key != res["key"] or rule.resource_type != res["type"]:
                continue
            cfg = fix(copy.deepcopy(cfg))
            changed = True
        out.append({**res, "config": cfg, "fingerprint": config_fingerprint(cfg)} if changed else res)
    return out
