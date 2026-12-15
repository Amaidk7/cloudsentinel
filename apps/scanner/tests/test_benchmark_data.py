from collections import Counter

from cloudsentinel.benchmark_data import generate_resources, mutate, summarize_phase
from cloudsentinel.engine import evaluate_resources
from cloudsentinel.rules import FAIL


def test_generates_exactly_n_deterministic_resources():
    a, b = generate_resources(1000, seed=3), generate_resources(1000, seed=3)
    assert len(a) == 1000 and a == b
    assert generate_resources(1000, seed=4) != a
    assert len({r["key"] for r in a}) == 1000  # unique keys


def test_mix_covers_every_resource_type_and_has_a_realistic_failure_share():
    res = generate_resources(1000)
    types = Counter(r["type"] for r in res)
    assert types["AWS::S3::Bucket"] >= 290 and types["AWS::EC2::SecurityGroup"] == 300
    assert len(types) == 6
    evals = evaluate_resources(res, provider="aws", account_id="bench")
    fails = sum(1 for e in evals if e.result.outcome == FAIL)
    assert 100 < fails < 2000


def test_mutate_changes_only_some_fingerprints_and_fixes_them():
    res = generate_resources(500)
    changed = mutate(res, 0.05)
    diff = [(o, n) for o, n in zip(res, changed) if o["fingerprint"] != n["fingerprint"]]
    assert 0 < len(diff) <= 25
    before = sum(1 for e in evaluate_resources(res, provider="aws", account_id="b") if e.result.outcome == FAIL)
    after = sum(1 for e in evaluate_resources(changed, provider="aws", account_id="b") if e.result.outcome == FAIL)
    assert after < before


def test_summarize_phase():
    rows = [
        {"status": "SUCCEEDED", "wait_s": 0.5, "run_s": 4.0, "resources": 1000, "rss_mb": 120.0},
        {"status": "SUCCEEDED", "wait_s": 1.5, "run_s": 6.0, "resources": 1000, "rss_mb": 150.0},
        {"status": "FAILED", "wait_s": 1.0, "run_s": 0.0, "resources": 0, "rss_mb": None},
    ]
    s = summarize_phase(rows, wall_seconds=8.0)
    assert s["failures"] == 1 and s["avg_run_s"] == 5.0 and s["max_run_s"] == 6.0
    assert s["avg_wait_s"] == 1.0 and s["resources_per_s"] == 250.0 and s["peak_rss_mb"] == 150.0
