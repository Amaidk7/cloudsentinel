from cloudsentinel.rules import FAIL, NOT_APPLICABLE, PASS, REGISTRY, UNKNOWN


def run(key, rtype, config):
    return REGISTRY[key].evaluate({"type": rtype, "key": "x", "config": config})


def test_at_least_15_rules_registered():
    assert len(REGISTRY) >= 15


# ---------- S3 ----------
S3 = "AWS::S3::Bucket"
ALL_FALSE = {k: False for k in ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets")}


def test_s3_public_bucket_fails_critical():
    r = run("S3_PUBLIC_ACCESS_BLOCKED", S3, {"PublicAccessBlockConfiguration": ALL_FALSE})
    assert r.outcome == FAIL and r.severity == "CRITICAL"


def test_s3_partial_block_fails_high():
    pab = dict(ALL_FALSE, BlockPublicAcls=True)
    r = run("S3_PUBLIC_ACCESS_BLOCKED", S3, {"PublicAccessBlockConfiguration": pab})
    assert r.outcome == FAIL and r.severity == "HIGH"


def test_s3_safe_bucket_passes():
    pab = {k: True for k in ALL_FALSE}
    assert run("S3_PUBLIC_ACCESS_BLOCKED", S3, {"PublicAccessBlockConfiguration": pab}).outcome == PASS


def test_s3_empty_pab_config_fails():
    # AWS returns "no configuration" when nothing is blocked
    assert run("S3_PUBLIC_ACCESS_BLOCKED", S3, {"PublicAccessBlockConfiguration": {}}).outcome == FAIL


def test_s3_missing_data_is_unknown_not_pass():
    assert run("S3_PUBLIC_ACCESS_BLOCKED", S3, {}).outcome == UNKNOWN


def test_s3_encryption():
    assert run("S3_ENCRYPTION_ENABLED", S3, {"ServerSideEncryptionConfiguration": None}).outcome == FAIL
    ok = {"ServerSideEncryptionConfiguration": {"Rules": [{"x": 1}]}}
    assert run("S3_ENCRYPTION_ENABLED", S3, ok).outcome == PASS
    assert run("S3_ENCRYPTION_ENABLED", S3, {}).outcome == UNKNOWN


def test_s3_versioning_and_logging():
    assert run("S3_VERSIONING_ENABLED", S3, {"Versioning": {}}).outcome == FAIL
    assert run("S3_VERSIONING_ENABLED", S3, {"Versioning": {"Status": "Enabled"}}).outcome == PASS
    assert run("S3_ACCESS_LOGGING_ENABLED", S3, {"Logging": {}}).outcome == FAIL
    assert run("S3_ACCESS_LOGGING_ENABLED", S3, {"Logging": {"TargetBucket": "logs"}}).outcome == PASS


# ---------- Security groups ----------
SG = "AWS::EC2::SecurityGroup"


def perm(port_from, port_to, cidr="0.0.0.0/0", proto="tcp", v6=None):
    p = {"IpProtocol": proto, "FromPort": port_from, "ToPort": port_to, "IpRanges": [{"CidrIp": cidr}]}
    if v6:
        p["Ipv6Ranges"] = [{"CidrIpv6": v6}]
    return p


def test_world_ssh_fails_for_open_ipv4():
    r = run("SG_NO_WORLD_SSH", SG, {"IpPermissions": [perm(22, 22)]})
    assert r.outcome == FAIL and r.severity == "CRITICAL"
    assert {"port": 22, "cidr": "0.0.0.0/0"} in r.evidence["exposed"]


def test_world_ssh_fails_for_open_ipv6():
    cfg = {"IpPermissions": [perm(22, 22, cidr="10.0.0.0/8", v6="::/0")]}
    assert run("SG_NO_WORLD_SSH", SG, cfg).outcome == FAIL


def test_world_ssh_fails_for_port_range_and_all_traffic():
    assert run("SG_NO_WORLD_SSH", SG, {"IpPermissions": [perm(0, 65535)]}).outcome == FAIL
    assert run("SG_NO_WORLD_SSH", SG, {"IpPermissions": [perm(None, None, proto="-1")]}).outcome == FAIL


def test_restricted_ssh_passes():
    assert run("SG_NO_WORLD_SSH", SG, {"IpPermissions": [perm(22, 22, cidr="10.0.0.0/8")]}).outcome == PASS


def test_other_port_open_is_fine_for_ssh_rule():
    assert run("SG_NO_WORLD_SSH", SG, {"IpPermissions": [perm(443, 443)]}).outcome == PASS


def test_rdp_and_db_ports():
    assert run("SG_NO_WORLD_RDP", SG, {"IpPermissions": [perm(3389, 3389)]}).outcome == FAIL
    assert run("SG_NO_WORLD_DATABASE_PORTS", SG, {"IpPermissions": [perm(5432, 5432)]}).outcome == FAIL
    assert run("SG_NO_WORLD_DATABASE_PORTS", SG, {"IpPermissions": [perm(443, 443)]}).outcome == PASS


def test_sg_missing_rules_is_unknown():
    assert run("SG_NO_WORLD_SSH", SG, {}).outcome == UNKNOWN


# ---------- IAM ----------
POL = "AWS::IAM::Policy"


def policy(*statements):
    return {"PolicyDocument": {"Version": "2012-10-17", "Statement": list(statements)}}


def test_admin_wildcard_fails():
    cfg = policy({"Effect": "Allow", "Action": "*", "Resource": "*"})
    assert run("IAM_NO_ADMIN_WILDCARD", POL, cfg).outcome == FAIL


def test_admin_wildcard_with_list_values_fails():
    cfg = policy({"Effect": "Allow", "Action": ["*"], "Resource": ["*"]})
    assert run("IAM_NO_ADMIN_WILDCARD", POL, cfg).outcome == FAIL


def test_narrow_policy_passes_both_iam_rules():
    cfg = policy({"Effect": "Allow", "Action": ["s3:GetObject"], "Resource": "arn:aws:s3:::b/*"})
    assert run("IAM_NO_ADMIN_WILDCARD", POL, cfg).outcome == PASS
    assert run("IAM_NO_WILDCARD_RESOURCE", POL, cfg).outcome == PASS


def test_deny_statement_is_ignored():
    cfg = policy({"Effect": "Deny", "Action": "*", "Resource": "*"})
    assert run("IAM_NO_ADMIN_WILDCARD", POL, cfg).outcome == PASS


def test_sensitive_action_on_all_resources_fails():
    cfg = policy({"Effect": "Allow", "Action": ["iam:CreateUser"], "Resource": "*"})
    r = run("IAM_NO_WILDCARD_RESOURCE", POL, cfg)
    assert r.outcome == FAIL and "iam:CreateUser" in r.evidence["actions"]


def test_single_statement_object_is_supported():
    cfg = {"PolicyDocument": {"Statement": {"Effect": "Allow", "Action": "*", "Resource": "*"}}}
    assert run("IAM_NO_ADMIN_WILDCARD", POL, cfg).outcome == FAIL


def test_iam_missing_document_is_unknown():
    assert run("IAM_NO_ADMIN_WILDCARD", POL, {}).outcome == UNKNOWN


def test_iam_user_mfa():
    assert run("IAM_USER_MFA_ENABLED", "AWS::IAM::User", {"MFAEnabled": False}).outcome == FAIL
    assert run("IAM_USER_MFA_ENABLED", "AWS::IAM::User", {"MFAEnabled": True}).outcome == PASS


# ---------- EBS / RDS / CloudTrail ----------
def test_ebs():
    t = "AWS::EC2::Volume"
    assert run("EBS_ENCRYPTION_ENABLED", t, {"Encrypted": False}).outcome == FAIL
    assert run("EBS_ENCRYPTION_ENABLED", t, {"Encrypted": True}).outcome == PASS
    assert run("EBS_ENCRYPTION_ENABLED", t, {}).outcome == UNKNOWN


def test_rds():
    t = "AWS::RDS::DBInstance"
    assert run("RDS_STORAGE_ENCRYPTED", t, {"StorageEncrypted": False}).outcome == FAIL
    assert run("RDS_PUBLIC_ACCESS_DISABLED", t, {"PubliclyAccessible": True}).outcome == FAIL
    assert run("RDS_PUBLIC_ACCESS_DISABLED", t, {"PubliclyAccessible": False}).outcome == PASS
    assert run("RDS_BACKUP_RETENTION", t, {"BackupRetentionPeriod": 1}).outcome == FAIL
    assert run("RDS_BACKUP_RETENTION", t, {"BackupRetentionPeriod": 7}).outcome == PASS
    assert run("RDS_PUBLIC_ACCESS_DISABLED", t, {}).outcome == UNKNOWN


def test_cloudtrail():
    t = "AWS::Account"
    assert run("CLOUDTRAIL_ENABLED", t, {"Trails": []}).outcome == FAIL
    assert run("CLOUDTRAIL_ENABLED", t, {"Trails": [{"IsLogging": False}]}).outcome == FAIL
    assert run("CLOUDTRAIL_ENABLED", t, {"Trails": [{"IsLogging": True}]}).outcome == PASS
    assert run("CLOUDTRAIL_ENABLED", t, {}).outcome == UNKNOWN


# ---------- generic behaviour ----------
def test_wrong_resource_type_is_not_applicable():
    assert run("EBS_ENCRYPTION_ENABLED", S3, {"Encrypted": False}).outcome == NOT_APPLICABLE


def test_malformed_input_never_crashes():
    rule = REGISTRY["SG_NO_WORLD_SSH"]
    assert rule.evaluate("garbage").outcome == UNKNOWN
    assert rule.evaluate({"type": SG, "config": "oops"}).outcome == UNKNOWN
    assert rule.evaluate({"type": SG, "config": {"IpPermissions": "bad"}}).outcome == UNKNOWN


def test_same_input_same_result():
    cfg = {"IpPermissions": [perm(22, 22)]}
    assert run("SG_NO_WORLD_SSH", SG, cfg) == run("SG_NO_WORLD_SSH", SG, cfg)


def test_result_carries_rule_version():
    assert run("EBS_ENCRYPTION_ENABLED", "AWS::EC2::Volume", {"Encrypted": False}).rule_version == 1
