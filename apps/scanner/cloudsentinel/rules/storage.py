from .base import FAIL, PASS, UNKNOWN, rule


def _flag(config, field, good_when):
    """PASS when config[field] == good_when, FAIL otherwise, UNKNOWN if missing."""
    if field not in config:
        return UNKNOWN, {"reason": f"{field} not collected"}
    value = bool(config[field])
    return (PASS if value == good_when else FAIL), {field: value}


@rule(
    key="EBS_ENCRYPTION_ENABLED",
    title="EBS volume is not encrypted",
    resource_type="AWS::EC2::Volume",
    severity="HIGH",
    remediation="Create an encrypted snapshot copy and replace the volume; enable EBS encryption by default.",
)
def ebs_encrypted(config):
    return _flag(config, "Encrypted", True)


@rule(
    key="RDS_STORAGE_ENCRYPTED",
    title="RDS storage encryption is disabled",
    resource_type="AWS::RDS::DBInstance",
    severity="HIGH",
    remediation="Restore from an encrypted snapshot copy; encryption cannot be switched on in place.",
)
def rds_encrypted(config):
    return _flag(config, "StorageEncrypted", True)


@rule(
    key="RDS_PUBLIC_ACCESS_DISABLED",
    title="RDS instance is publicly accessible",
    resource_type="AWS::RDS::DBInstance",
    severity="HIGH",
    remediation="Turn off public accessibility and connect through private subnets or a VPN.",
)
def rds_not_public(config):
    return _flag(config, "PubliclyAccessible", False)


@rule(
    key="RDS_BACKUP_RETENTION",
    title="RDS backup retention is shorter than 7 days",
    resource_type="AWS::RDS::DBInstance",
    severity="MEDIUM",
    remediation="Set the automated backup retention period to at least 7 days.",
)
def rds_backup_retention(config):
    if "BackupRetentionPeriod" not in config:
        return UNKNOWN, {"reason": "BackupRetentionPeriod not collected"}
    days = config["BackupRetentionPeriod"]
    return (PASS if days >= 7 else FAIL), {"retention_days": days}
