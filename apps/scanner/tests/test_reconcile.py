"""Simulates several scans in a row against an in-memory findings table."""
from cloudsentinel.engine import evaluate_resources
from cloudsentinel.findings.lifecycle import apply_scan_result
from cloudsentinel.findings.reconcile import ExistingFinding, plan_finding_changes, summarize
from cloudsentinel.findings.redact import redact

ACCOUNT = "demo-123"


def bucket(public: bool):
    flag = not public
    return {"type": "AWS::S3::Bucket", "key": "demo-customer-records", "region": "us-east-1", "config": {
        "PublicAccessBlockConfiguration": dict.fromkeys(
            ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"), flag),
        "ServerSideEncryptionConfiguration": {"Rules": [{"x": 1}]},
        "Versioning": {"Status": "Enabled"},
        "Logging": {"TargetBucket": "logs"},
    }}


class Table:
    """What PgStore would keep in the database."""

    def __init__(self):
        self.rows = {}  # fingerprint -> dict(id, status, recurrence)
        self.history = []

    def scan(self, resources):
        evals = evaluate_resources(resources, provider="aws", account_id=ACCOUNT)
        ids = {(r["type"], r["key"]): f"res-{r['key']}" for r in resources}
        existing = {fp: ExistingFinding(r["id"], r["status"]) for fp, r in self.rows.items()}
        changes = plan_finding_changes(evals, existing, ids)
        for c in changes:
            if c.kind == "create":
                self.rows[c.fingerprint] = {"id": f"f{len(self.rows)}", "status": "OPEN", "recurrence": 0}
                self.history.append((self.rows[c.fingerprint]["id"], None, "OPEN"))
            elif c.kind == "reopen":
                self.rows[c.fingerprint].update(status="REOPENED")
                self.rows[c.fingerprint]["recurrence"] += 1
                self.history.append((c.finding_id, "RESOLVED", "REOPENED"))
            elif c.kind == "resolve":
                self.rows[c.fingerprint]["status"] = "RESOLVED"
                self.history.append((c.finding_id, c.from_status, "RESOLVED"))
        return summarize(changes)


def test_public_bucket_creates_exactly_one_finding():
    t = Table()
    assert t.scan([bucket(public=True)]) == {"created": 1, "reopened": 0, "resolved": 0, "touched": 0}
    assert len(t.rows) == 1


def test_safe_bucket_creates_no_finding():
    t = Table()
    t.scan([bucket(public=False)])
    assert t.rows == {}


def test_repeating_the_same_scan_never_duplicates():
    t = Table()
    t.scan([bucket(public=True)])
    for _ in range(3):
        assert t.scan([bucket(public=True)]) == {"created": 0, "reopened": 0, "resolved": 0, "touched": 1}
    assert len(t.rows) == 1 and len(t.history) == 1


def test_fix_then_rescan_resolves_and_regression_reopens():
    t = Table()
    t.scan([bucket(public=True)])
    assert t.scan([bucket(public=False)])["resolved"] == 1
    assert [r["status"] for r in t.rows.values()] == ["RESOLVED"]

    assert t.scan([bucket(public=True)])["reopened"] == 1  # same row, not a new one
    row = next(iter(t.rows.values()))
    assert row["status"] == "REOPENED" and row["recurrence"] == 1 and len(t.rows) == 1
    assert [h[2] for h in t.history] == ["OPEN", "RESOLVED", "REOPENED"]


def test_missing_data_never_resolves_a_finding():
    t = Table()
    t.scan([bucket(public=True)])
    unknown = bucket(public=True)
    del unknown["config"]["PublicAccessBlockConfiguration"]  # data not collected this time
    t.scan([unknown])
    assert next(iter(t.rows.values()))["status"] == "OPEN"


def test_resource_missing_from_partial_inventory_is_left_alone():
    t = Table()
    t.scan([bucket(public=True)])
    assert t.scan([]) == {"created": 0, "reopened": 0, "resolved": 0, "touched": 0}
    assert next(iter(t.rows.values()))["status"] == "OPEN"


def test_apply_scan_result_table():
    assert apply_scan_result(None, "FAIL") == "OPEN"
    assert apply_scan_result("RESOLVED", "FAIL") == "REOPENED"
    assert apply_scan_result("IN_PROGRESS", "FAIL") is None
    assert apply_scan_result("ACCEPTED_RISK", "FAIL") is None
    for s in ("OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED"):
        assert apply_scan_result(s, "PASS") == "RESOLVED"
    assert apply_scan_result("ACCEPTED_RISK", "PASS") is None  # accepted is not fixed
    assert apply_scan_result("OPEN", "UNKNOWN") is None
    assert apply_scan_result(None, "PASS") is None


def test_evidence_is_redacted():
    assert redact({"password": "x", "nested": {"apiKey": "k", "exposed": [{"port": 22}]}}) == {
        "password": "[REDACTED]", "nested": {"apiKey": "[REDACTED]", "exposed": [{"port": 22}]}}
