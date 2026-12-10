from cloudsentinel.rules import FAIL, PASS, REGISTRY
from cloudsentinel.simulator_fixes import FIXES, apply_fixes

OFF = dict.fromkeys(("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"), False)
WORLD = [{"IpProtocol": "tcp", "FromPort": 0, "ToPort": 65535,
          "IpRanges": [{"CidrIp": "0.0.0.0/0"}], "Ipv6Ranges": [{"CidrIpv6": "::/0"}]}]
ADMIN = {"PolicyDocument": {"Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}]}}
IAM_SENSITIVE = {"PolicyDocument": {"Statement": [{"Effect": "Allow", "Action": ["iam:CreateUser"], "Resource": "*"}]}}

# one FAILING sample per rule: (resource type, config)
FAILING = {
    "S3_PUBLIC_ACCESS_BLOCKED": ("AWS::S3::Bucket", {"PublicAccessBlockConfiguration": OFF}),
    "S3_ENCRYPTION_ENABLED": ("AWS::S3::Bucket", {"ServerSideEncryptionConfiguration": None}),
    "S3_VERSIONING_ENABLED": ("AWS::S3::Bucket", {"Versioning": {}}),
    "S3_ACCESS_LOGGING_ENABLED": ("AWS::S3::Bucket", {"Logging": {}}),
    "IAM_NO_ADMIN_WILDCARD": ("AWS::IAM::Policy", ADMIN),
    "IAM_NO_WILDCARD_RESOURCE": ("AWS::IAM::Policy", IAM_SENSITIVE),
    "IAM_USER_MFA_ENABLED": ("AWS::IAM::User", {"MFAEnabled": False}),
    "SG_NO_WORLD_SSH": ("AWS::EC2::SecurityGroup", {"IpPermissions": WORLD}),
    "SG_NO_WORLD_RDP": ("AWS::EC2::SecurityGroup", {"IpPermissions": WORLD}),
    "SG_NO_WORLD_DATABASE_PORTS": ("AWS::EC2::SecurityGroup", {"IpPermissions": WORLD}),
    "EBS_ENCRYPTION_ENABLED": ("AWS::EC2::Volume", {"Encrypted": False}),
    "RDS_STORAGE_ENCRYPTED": ("AWS::RDS::DBInstance", {"StorageEncrypted": False}),
    "RDS_PUBLIC_ACCESS_DISABLED": ("AWS::RDS::DBInstance", {"PubliclyAccessible": True}),
    "RDS_BACKUP_RETENTION": ("AWS::RDS::DBInstance", {"BackupRetentionPeriod": 1}),
    "CLOUDTRAIL_ENABLED": ("AWS::Account", {"Trails": []}),
}


def resource(rule_key):
    rtype, config = FAILING[rule_key]
    return {"type": rtype, "key": "r1", "region": "us-east-1", "config": config, "tags": {}, "fingerprint": "old"}


def test_every_rule_has_a_fix_and_a_failing_sample():
    assert set(FIXES) == set(REGISTRY) == set(FAILING)


def test_each_fix_makes_its_rule_pass():
    for rule_key in FIXES:
        res = resource(rule_key)
        assert REGISTRY[rule_key].evaluate(res).outcome == FAIL, rule_key  # sample really fails
        fixed = apply_fixes([res], [(rule_key, "r1")])[0]
        assert REGISTRY[rule_key].evaluate(fixed).outcome == PASS, rule_key


def test_fix_changes_fingerprint_and_leaves_input_untouched():
    res = resource("EBS_ENCRYPTION_ENABLED")
    fixed = apply_fixes([res], [("EBS_ENCRYPTION_ENABLED", "r1")])[0]
    assert fixed["fingerprint"] != "old"
    assert res["config"] == {"Encrypted": False}  # original not mutated


def test_fix_only_touches_the_named_resource_and_matching_type():
    a, b = resource("EBS_ENCRYPTION_ENABLED"), resource("EBS_ENCRYPTION_ENABLED")
    b["key"] = "r2"
    out = apply_fixes([a, b], [("EBS_ENCRYPTION_ENABLED", "r2")])
    assert out[0]["config"]["Encrypted"] is False and out[1]["config"]["Encrypted"] is True
    # same key, wrong resource type -> ignored
    s3 = {"type": "AWS::S3::Bucket", "key": "r2", "region": "x", "config": {"Versioning": {}}, "tags": {}, "fingerprint": "f"}
    assert apply_fixes([s3], [("EBS_ENCRYPTION_ENABLED", "r2")])[0] is s3


def test_one_ssh_fix_does_not_hide_other_problems():
    # fixing SSH on a group that is open to the world on ALL ports still leaves RDP/db exposure? No:
    # the world CIDR is replaced for that permission, so every port rule passes. Verify explicitly.
    res = resource("SG_NO_WORLD_SSH")
    fixed = apply_fixes([res], [("SG_NO_WORLD_SSH", "r1")])[0]
    assert REGISTRY["SG_NO_WORLD_SSH"].evaluate(fixed).outcome == PASS
    assert fixed["config"]["IpPermissions"][0]["IpRanges"] == [{"CidrIp": "10.0.0.0/8"}]
    assert fixed["config"]["IpPermissions"][0]["Ipv6Ranges"] == []
