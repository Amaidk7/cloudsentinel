"""Run all rules on made-up (synthetic) resources and print the findings.

Run from apps/scanner:   python scripts/demo_scan.py
No AWS account, no network, no cost.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cloudsentinel.engine import evaluate_resources  # noqa: E402
from cloudsentinel.rules import FAIL  # noqa: E402

ALL_OFF = dict.fromkeys(("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"), False)
ALL_ON = dict.fromkeys(ALL_OFF, True)

DEMO_RESOURCES = [
    {"type": "AWS::S3::Bucket", "key": "demo-customer-records", "config": {
        "PublicAccessBlockConfiguration": ALL_OFF, "ServerSideEncryptionConfiguration": None,
        "Versioning": {}, "Logging": {}}},
    {"type": "AWS::S3::Bucket", "key": "demo-safe-assets", "config": {
        "PublicAccessBlockConfiguration": ALL_ON,
        "ServerSideEncryptionConfiguration": {"Rules": [{"SSE": "AES256"}]},
        "Versioning": {"Status": "Enabled"}, "Logging": {"TargetBucket": "demo-logs"}}},
    {"type": "AWS::IAM::Policy", "key": "demo-admin-policy", "config": {
        "PolicyDocument": {"Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}]}}},
    {"type": "AWS::EC2::SecurityGroup", "key": "sg-demo-open", "config": {
        "IpPermissions": [{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22,
                           "IpRanges": [{"CidrIp": "0.0.0.0/0"}]}]}},
    {"type": "AWS::RDS::DBInstance", "key": "demo-db", "config": {
        "StorageEncrypted": False, "PubliclyAccessible": True, "BackupRetentionPeriod": 1}},
    {"type": "AWS::Account", "key": "demo-account", "config": {"Trails": []}},
]

if __name__ == "__main__":
    evals = evaluate_resources(DEMO_RESOURCES, provider="aws", account_id="demo-123456789012")
    findings = [e for e in evals if e.result.outcome == FAIL]
    print(f"Checked {len(DEMO_RESOURCES)} resources, ran {len(evals)} checks, found {len(findings)} issues.\n")
    for e in findings:
        print(f"[{e.result.severity:<8}] {e.result.rule_key:<28} {e.resource_key}")
        print(f"           {e.result.remediation}\n")
