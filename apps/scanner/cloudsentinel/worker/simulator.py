"""Where a SIMULATED account's 'cloud' comes from: synthetic Moto fixtures.

Moto patches boto3 for the whole process, so this must run one scan at a time per process.
To scale out, start more worker processes (not threads).
"""
from __future__ import annotations

from ..adapters.moto_adapter import MotoAwsAdapter
from ..adapters.provider_interface import InventoryResult
from ..demo_fixtures import seed_demo_account, use_fake_credentials


def load_simulated_inventory(account_ref: str, region: str) -> InventoryResult:
    from moto import mock_aws

    use_fake_credentials()  # real AWS keys can never be used here
    with mock_aws():
        seed_demo_account(region)
        return MotoAwsAdapter().list_resources(account_ref, region)
