"""Read AWS configuration with boto3. Under `moto.mock_aws()` nothing real is touched.

Only READ calls (list/describe/get) are used here. This adapter never changes anything.
"""
from __future__ import annotations

import json
from typing import Any, Callable

import boto3
from botocore.exceptions import ClientError

from ..inventory.normalize import make_resource, tags_to_dict
from .provider_interface import CloudProviderAdapter, InventoryResult

NO_PAB = "NoSuchPublicAccessBlockConfiguration"
NO_ENCRYPTION = "ServerSideEncryptionConfigurationNotFoundError"
NO_TAGS = "NoSuchTagSet"


def _optional(call: Callable[[], Any], missing_code: str, default: Any) -> Any:
    """Run a boto3 call; an AWS 'not configured' error becomes `default`."""
    try:
        return call()
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == missing_code:
            return default
        raise


class MotoAwsAdapter(CloudProviderAdapter):
    def __init__(self, session: boto3.session.Session | None = None):
        self._session = session or boto3.session.Session()

    def _client(self, service: str, region: str):
        return self._session.client(service, region_name=region)

    def list_resources(self, account_ref: str, region: str) -> InventoryResult:
        collectors = {
            "s3": self._s3,
            "iam": self._iam,
            "ec2": self._ec2,
            "rds": self._rds,
            "cloudtrail": self._account,
        }
        result = InventoryResult()
        for service, collect in collectors.items():
            try:
                result.resources.extend(collect(account_ref, region))
            except Exception as exc:  # one broken service must not kill the scan
                # Store only the error type: messages can contain sensitive details.
                result.errors[service] = type(exc).__name__
        return result

    # ---------------- S3 ----------------
    def _s3(self, account_ref: str, region: str) -> list[dict]:
        s3 = self._client("s3", region)
        out = []
        for bucket in s3.list_buckets().get("Buckets", []):
            name = bucket["Name"]
            pab = _optional(
                lambda: s3.get_public_access_block(Bucket=name)["PublicAccessBlockConfiguration"],
                NO_PAB, {},
            )
            enc = _optional(
                lambda: s3.get_bucket_encryption(Bucket=name)["ServerSideEncryptionConfiguration"],
                NO_ENCRYPTION, None,
            )
            tags = _optional(lambda: s3.get_bucket_tagging(Bucket=name)["TagSet"], NO_TAGS, [])
            versioning = s3.get_bucket_versioning(Bucket=name)
            logging_cfg = s3.get_bucket_logging(Bucket=name).get("LoggingEnabled") or {}
            config = {
                "PublicAccessBlockConfiguration": pab,
                "ServerSideEncryptionConfiguration": enc,
                "Versioning": {"Status": versioning["Status"]} if "Status" in versioning else {},
                "Logging": {"TargetBucket": logging_cfg["TargetBucket"]} if "TargetBucket" in logging_cfg else {},
            }
            out.append(make_resource(rtype="AWS::S3::Bucket", key=name, region=region,
                                     config=config, tags=tags_to_dict(tags)))
        return out

    # ---------------- IAM (global service) ----------------
    def _iam(self, account_ref: str, region: str) -> list[dict]:
        iam = self._client("iam", region)
        out = []
        for page in iam.get_paginator("list_policies").paginate(Scope="Local"):
            for pol in page["Policies"]:
                version = iam.get_policy_version(
                    PolicyArn=pol["Arn"], VersionId=pol["DefaultVersionId"]
                )["PolicyVersion"]
                doc = version["Document"]
                if isinstance(doc, str):
                    doc = json.loads(doc)
                out.append(make_resource(
                    rtype="AWS::IAM::Policy", key=pol["PolicyName"], region="global",
                    config={"Arn": pol["Arn"], "PolicyDocument": doc},
                ))
        for page in iam.get_paginator("list_users").paginate():
            for user in page["Users"]:
                devices = iam.list_mfa_devices(UserName=user["UserName"])["MFADevices"]
                out.append(make_resource(
                    rtype="AWS::IAM::User", key=user["UserName"], region="global",
                    config={"MFAEnabled": len(devices) > 0},
                ))
        return out

    # ---------------- EC2: security groups + EBS volumes ----------------
    def _ec2(self, account_ref: str, region: str) -> list[dict]:
        ec2 = self._client("ec2", region)
        out = []
        for page in ec2.get_paginator("describe_security_groups").paginate():
            for sg in page["SecurityGroups"]:
                out.append(make_resource(
                    rtype="AWS::EC2::SecurityGroup", key=f"demo-sg:{region}:{sg['GroupName']}", region=region,
                    config={
                        "GroupName": sg["GroupName"],
                        "Description": sg.get("Description", ""),
                        "IpPermissions": sg.get("IpPermissions", []),
                    },
                    tags=tags_to_dict(sg.get("Tags")),
                ))
        for page in ec2.get_paginator("describe_volumes").paginate():
            for vol in page["Volumes"]:
                out.append(make_resource(
                    rtype="AWS::EC2::Volume", key=vol["VolumeId"], region=region,
                    config={
                        "Encrypted": bool(vol.get("Encrypted", False)),
                        "Size": vol.get("Size"),
                        "VolumeType": vol.get("VolumeType"),
                    },
                    tags=tags_to_dict(vol.get("Tags")),
                ))
        return out

    # ---------------- RDS ----------------
    def _rds(self, account_ref: str, region: str) -> list[dict]:
        rds = self._client("rds", region)
        out = []
        for page in rds.get_paginator("describe_db_instances").paginate():
            for db in page["DBInstances"]:
                out.append(make_resource(
                    rtype="AWS::RDS::DBInstance", key=db["DBInstanceIdentifier"], region=region,
                    config={
                        "Engine": db.get("Engine"),
                        "DBInstanceClass": db.get("DBInstanceClass"),
                        "StorageEncrypted": bool(db.get("StorageEncrypted", False)),
                        "PubliclyAccessible": bool(db.get("PubliclyAccessible", False)),
                        "BackupRetentionPeriod": db.get("BackupRetentionPeriod", 0),
                    },
                ))
        return out

    # ---------------- Account-level: CloudTrail ----------------
    def _account(self, account_ref: str, region: str) -> list[dict]:
        ct = self._client("cloudtrail", region)
        trails = []
        for trail in ct.describe_trails().get("trailList", []):
            status = ct.get_trail_status(Name=trail["TrailARN"])
            trails.append({"Name": trail["Name"], "IsLogging": bool(status.get("IsLogging"))})
        return [make_resource(rtype="AWS::Account", key=account_ref, region=region,
                              config={"Trails": trails})]
