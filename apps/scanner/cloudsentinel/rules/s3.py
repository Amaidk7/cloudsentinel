from .base import FAIL, PASS, UNKNOWN, rule

PAB_SETTINGS = ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets")


@rule(
    key="S3_PUBLIC_ACCESS_BLOCKED",
    title="S3 public access is not fully blocked",
    resource_type="AWS::S3::Bucket",
    severity="HIGH",
    remediation=(
        "Review the bucket policy and ACLs, then enable all four S3 Block Public "
        "Access settings where appropriate."
    ),
)
def s3_public_access_blocked(config):
    if "PublicAccessBlockConfiguration" not in config:
        return UNKNOWN, {"reason": "PublicAccessBlockConfiguration not collected"}
    pab = config["PublicAccessBlockConfiguration"] or {}
    evidence = {name: bool(pab.get(name, False)) for name in PAB_SETTINGS}
    if all(evidence.values()):
        return PASS, evidence
    # Nothing blocked at all is worse than a partial block.
    severity = "CRITICAL" if not any(evidence.values()) else "HIGH"
    return FAIL, evidence, severity


@rule(
    key="S3_ENCRYPTION_ENABLED",
    title="S3 default encryption is not configured",
    resource_type="AWS::S3::Bucket",
    severity="HIGH",
    remediation="Enable default server-side encryption (SSE-S3 or SSE-KMS) on the bucket.",
)
def s3_encryption_enabled(config):
    if "ServerSideEncryptionConfiguration" not in config:
        return UNKNOWN, {"reason": "encryption configuration not collected"}
    enc = config["ServerSideEncryptionConfiguration"]
    rules = (enc or {}).get("Rules") or []
    if rules:
        return PASS, {"rules": len(rules)}
    return FAIL, {"rules": 0}


@rule(
    key="S3_VERSIONING_ENABLED",
    title="S3 versioning is not enabled",
    resource_type="AWS::S3::Bucket",
    severity="MEDIUM",
    remediation="Enable bucket versioning so overwritten or deleted objects can be recovered.",
)
def s3_versioning_enabled(config):
    if "Versioning" not in config:
        return UNKNOWN, {"reason": "versioning not collected"}
    status = (config["Versioning"] or {}).get("Status")
    return (PASS if status == "Enabled" else FAIL), {"status": status or "Disabled"}


@rule(
    key="S3_ACCESS_LOGGING_ENABLED",
    title="S3 server access logging is not enabled",
    resource_type="AWS::S3::Bucket",
    severity="LOW",
    remediation="Enable server access logging to a separate, restricted log bucket.",
)
def s3_access_logging(config):
    if "Logging" not in config:
        return UNKNOWN, {"reason": "logging not collected"}
    enabled = bool((config["Logging"] or {}).get("TargetBucket"))
    return (PASS if enabled else FAIL), {"logging_enabled": enabled}
