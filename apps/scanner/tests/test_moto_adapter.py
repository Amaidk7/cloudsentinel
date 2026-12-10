"""Adapter tests against Moto. Skipped automatically if moto is not installed."""
import pytest

pytest.importorskip("moto")

from cloudsentinel.worker.simulator import load_simulated_inventory
from moto import mock_aws  # noqa: E402

from cloudsentinel.adapters.moto_adapter import MotoAwsAdapter  # noqa: E402
from cloudsentinel.demo_fixtures import (  # noqa: E402
    DEMO_ACCOUNT_REF, DEMO_REGION, seed_demo_account, use_fake_credentials,
)
from cloudsentinel.engine import evaluate_resources  # noqa: E402
from cloudsentinel.rules import FAIL  # noqa: E402


@pytest.fixture
def seeded():
    use_fake_credentials()
    with mock_aws():
        seed_demo_account(DEMO_REGION)
        yield MotoAwsAdapter()


def fails_for(inventory, rule_key):
    evals = evaluate_resources(inventory.resources, provider="aws", account_id=DEMO_ACCOUNT_REF)
    return [e for e in evals if e.result.rule_key == rule_key and e.result.outcome == FAIL]


def test_inventory_is_complete_and_has_every_type(seeded):
    inv = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    assert inv.complete, inv.errors
    types = {r["type"] for r in inv.resources}
    assert {"AWS::S3::Bucket", "AWS::IAM::Policy", "AWS::IAM::User", "AWS::EC2::SecurityGroup",
            "AWS::EC2::Volume", "AWS::RDS::DBInstance", "AWS::Account"} <= types


def test_public_bucket_creates_exactly_one_finding(seeded):
    inv = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    bad = fails_for(inv, "S3_PUBLIC_ACCESS_BLOCKED")
    assert [e.resource_key for e in bad] == ["demo-customer-records"]
    assert bad[0].result.severity == "CRITICAL"


def test_world_ssh_only_flags_the_open_group(seeded):
    inv = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    flagged = {e.resource_key for e in fails_for(inv, "SG_NO_WORLD_SSH")}
    names = {r["key"]: r["config"]["GroupName"] for r in inv.resources
             if r["type"] == "AWS::EC2::SecurityGroup"}
    assert {names[k] for k in flagged} == {"demo-open-sg"}


def test_admin_policy_flagged_narrow_policy_not(seeded):
    inv = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    assert [e.resource_key for e in fails_for(inv, "IAM_NO_ADMIN_WILDCARD")] == ["demo-admin-policy"]


def test_repeated_inventory_is_identical(seeded):
    a = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    b = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    key = lambda r: (r["type"], r["key"])
    assert [(r["key"], r["fingerprint"]) for r in sorted(a.resources, key=key)] == \
           [(r["key"], r["fingerprint"]) for r in sorted(b.resources, key=key)]


def test_one_failing_service_gives_partial_result(seeded, monkeypatch):
    def boom(account_ref, region):
        raise RuntimeError("simulated outage")

    monkeypatch.setattr(seeded, "_rds", boom)
    inv = seeded.list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)
    assert inv.errors == {"rds": "RuntimeError"} and not inv.complete
    assert any(r["type"] == "AWS::S3::Bucket" for r in inv.resources)  # others survive
    assert not any(r["type"] == "AWS::RDS::DBInstance" for r in inv.resources)




def test_simulated_inventory_security_group_keys_are_stable_across_sessions():
    first = load_simulated_inventory(DEMO_ACCOUNT_REF, DEMO_REGION)
    second = load_simulated_inventory(DEMO_ACCOUNT_REF, DEMO_REGION)

    def security_group_keys(inv):
        return {
            r["config"]["GroupName"]: r["key"]
            for r in inv.resources
            if r["type"] == "AWS::EC2::SecurityGroup"
        }

    expected = {
        "demo-open-sg": f"demo-sg:{DEMO_REGION}:demo-open-sg",
        "demo-restricted-sg": f"demo-sg:{DEMO_REGION}:demo-restricted-sg",
        "default": f"demo-sg:{DEMO_REGION}:default",
    }

    assert security_group_keys(first) == expected
    assert security_group_keys(second) == expected