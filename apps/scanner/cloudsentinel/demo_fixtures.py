"""Create SYNTHETIC AWS resources inside Moto. Everything here is fake.

Call these only inside `with moto.mock_aws():`.
"""
from __future__ import annotations

import json
import os

import boto3

DEMO_ACCOUNT_REF = "demo-123456789012"
DEMO_REGION = "us-east-1"


def use_fake_credentials() -> None:
    """Safety net: guarantee boto3 can never pick up your real AWS keys."""
    os.environ["AWS_ACCESS_KEY_ID"] = "testing"
    os.environ["AWS_SECRET_ACCESS_KEY"] = "testing"
    os.environ["AWS_SECURITY_TOKEN"] = "testing"
    os.environ["AWS_SESSION_TOKEN"] = "testing"
    os.environ["AWS_DEFAULT_REGION"] = DEMO_REGION
    os.environ.pop("AWS_PROFILE", None)


def _policy(statements: list[dict]) -> str:
    return json.dumps({"Version": "2012-10-17", "Statement": statements})


def seed_demo_account(region: str = DEMO_REGION) -> None:
    s3 = boto3.client("s3", region_name=region)
    iam = boto3.client("iam", region_name=region)
    ec2 = boto3.client("ec2", region_name=region)
    rds = boto3.client("rds", region_name=region)

    # --- S3: one deliberately risky bucket, one safe bucket ---
    s3.create_bucket(Bucket="demo-customer-records")
    s3.put_public_access_block(
        Bucket="demo-customer-records",
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": False, "IgnorePublicAcls": False,
            "BlockPublicPolicy": False, "RestrictPublicBuckets": False,
        },
    )
    s3.put_bucket_tagging(
        Bucket="demo-customer-records",
        Tagging={"TagSet": [{"Key": "env", "Value": "production"},
                            {"Key": "data", "Value": "synthetic"}]},
    )

    s3.create_bucket(Bucket="demo-safe-assets")
    s3.put_public_access_block(
        Bucket="demo-safe-assets",
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": True, "IgnorePublicAcls": True,
            "BlockPublicPolicy": True, "RestrictPublicBuckets": True,
        },
    )
    s3.put_bucket_encryption(
        Bucket="demo-safe-assets",
        ServerSideEncryptionConfiguration={
            "Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]
        },
    )
    s3.put_bucket_versioning(Bucket="demo-safe-assets",
                             VersioningConfiguration={"Status": "Enabled"})

    # --- IAM: narrow policy, over-permissive policy, user without MFA ---
    iam.create_policy(
        PolicyName="demo-narrow-policy",
        PolicyDocument=_policy([{"Effect": "Allow", "Action": ["s3:GetObject"],
                                 "Resource": "arn:aws:s3:::demo-safe-assets/*"}]),
    )
    iam.create_policy(
        PolicyName="demo-admin-policy",
        PolicyDocument=_policy([{"Effect": "Allow", "Action": "*", "Resource": "*"}]),
    )
    iam.create_user(UserName="demo-dev-user")

    # --- EC2 security groups ---
    open_sg = ec2.create_security_group(GroupName="demo-open-sg",
                                        Description="synthetic: SSH open to world")
    ec2.authorize_security_group_ingress(
        GroupId=open_sg["GroupId"],
        IpPermissions=[{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22,
                        "IpRanges": [{"CidrIp": "0.0.0.0/0"}]}],
    )
    safe_sg = ec2.create_security_group(GroupName="demo-restricted-sg",
                                        Description="synthetic: SSH from private range")
    ec2.authorize_security_group_ingress(
        GroupId=safe_sg["GroupId"],
        IpPermissions=[{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22,
                        "IpRanges": [{"CidrIp": "10.0.0.0/8"}]}],
    )

    # --- EBS: one unencrypted, one encrypted ---
    ec2.create_volume(AvailabilityZone=f"{region}a", Size=8, Encrypted=False)
    ec2.create_volume(AvailabilityZone=f"{region}a", Size=8, Encrypted=True)

    # --- RDS: insecure demo database (password is a meaningless placeholder) ---
    rds.create_db_instance(
        DBInstanceIdentifier="demo-db",
        DBInstanceClass="db.t3.micro",
        Engine="postgres",
        MasterUsername="demo_admin",
        MasterUserPassword="not-a-real-password",
        AllocatedStorage=20,
        StorageEncrypted=False,
        PubliclyAccessible=True,
        BackupRetentionPeriod=1,
    )
    # CloudTrail: intentionally none -> CLOUDTRAIL_ENABLED will FAIL
