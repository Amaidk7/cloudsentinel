import pytest

from cloudsentinel.engine import evaluate_resources
from cloudsentinel.findings.fingerprint import finding_fingerprint
from cloudsentinel.findings.lifecycle import InvalidTransition, transition
from cloudsentinel.findings.risk import risk_score


def test_fingerprint_is_stable_and_unique():
    a = finding_fingerprint("aws", "acct1", "AWS::S3::Bucket", "b1", "S3_PUBLIC_ACCESS_BLOCKED")
    b = finding_fingerprint("aws", "acct1", "AWS::S3::Bucket", "b1", "S3_PUBLIC_ACCESS_BLOCKED")
    c = finding_fingerprint("aws", "acct1", "AWS::S3::Bucket", "b2", "S3_PUBLIC_ACCESS_BLOCKED")
    assert a == b and a != c and len(a) == 64


def test_repeated_scan_gives_identical_fingerprints():
    res = [{"type": "AWS::EC2::Volume", "key": "vol-1", "config": {"Encrypted": False}}]
    first = evaluate_resources(res, provider="aws", account_id="a1")
    second = evaluate_resources(res, provider="aws", account_id="a1")
    assert [e.fingerprint for e in first] == [e.fingerprint for e in second]


def test_engine_only_runs_matching_rules():
    res = [{"type": "AWS::EC2::Volume", "key": "vol-1", "config": {"Encrypted": False}}]
    keys = {e.result.rule_key for e in evaluate_resources(res, provider="aws", account_id="a1")}
    assert keys == {"EBS_ENCRYPTION_ENABLED"}


def test_risk_score_formula():
    assert risk_score(exposure=100, resource_criticality=100, control_severity=100, business_context=100) == 100
    assert risk_score(exposure=80, resource_criticality=60, control_severity=90, business_context=40) == 70


def test_risk_score_unknown_context_is_none():
    assert risk_score(exposure=80, resource_criticality=None, control_severity=90, business_context=40) is None


def test_risk_score_rejects_out_of_range():
    with pytest.raises(ValueError):
        risk_score(exposure=101, resource_criticality=1, control_severity=1, business_context=1)


def test_normal_lifecycle():
    assert transition("OPEN", "ACKNOWLEDGED") == "ACKNOWLEDGED"
    assert transition("ACKNOWLEDGED", "IN_PROGRESS") == "IN_PROGRESS"
    assert transition("IN_PROGRESS", "RESOLVED", verified=True) == "RESOLVED"
    assert transition("RESOLVED", "REOPENED") == "REOPENED"


def test_resolved_needs_verification():
    with pytest.raises(InvalidTransition):
        transition("IN_PROGRESS", "RESOLVED")


def test_accepted_risk_needs_reason_and_approver():
    with pytest.raises(InvalidTransition):
        transition("OPEN", "ACCEPTED_RISK", reason="legacy")
    assert transition("OPEN", "ACCEPTED_RISK", reason="legacy", approver="owner") == "ACCEPTED_RISK"


def test_illegal_jump_is_rejected():
    with pytest.raises(InvalidTransition):
        transition("OPEN", "RESOLVED", verified=True)
