from cloudsentinel.adapters.provider_interface import InventoryResult
from cloudsentinel.inventory.normalize import make_resource
from cloudsentinel.findings.reconcile import ExistingFinding
from cloudsentinel.worker.models import Account, ScanJobRow
from cloudsentinel.worker.runner import backoff_seconds, run_scan


class FakeStore:
    """In-memory stand-in for the database."""

    def __init__(self, *, mode="SIMULATED", account_exists=True, cancel=False, attempts=0):
        self.status = "QUEUED"
        self.attempts = attempts
        self.progress = 0
        self.events = []
        self.saved = []
        self.error_summary = None
        self.resources_seen = None
        self.findings = {}  # fingerprint -> ExistingFinding
        self.fixes = []
        self.history = []
        self._mode, self._account_exists, self._cancel = mode, account_exists, cancel

    def claim(self, scan_id):
        if self.status != "QUEUED":
            return None
        self.status = "RUNNING"
        self.attempts += 1
        return ScanJobRow(scan_id, "org1", "acc1", "us-east-1", "FULL", self.attempts)

    def get_account(self, org, account_id):
        if not self._account_exists or org != "org1":
            return None
        return Account(account_id, org, "Demo", "demo-123", self._mode, "aws")

    def set_progress(self, scan_id, progress):
        self.progress = progress

    def add_event(self, scan_id, key, payload):
        self.events.append((key, payload))

    def is_cancel_requested(self, scan_id):
        return self._cancel

    def load_simulator_fixes(self, account_id):
        return list(self.fixes)


    def migrate_simulator_resource_keys(
        self, account_id, provider, external_account_ref, resources
    ):
        return 0

    def expire_accepted_risks(self, org, account_id):
        return 0

    def resource_ids(self, account_id):
        return {(r["type"], r["key"]): f"res-{r['key']}" for r in self.saved}

    def load_findings(self, org, account_id):
        return dict(self.findings)

    def apply_finding_changes(self, org, account_id, scan_id, changes):
        counts = {"created": 0, "reopened": 0, "resolved": 0, "touched": 0}
        names = {"create": "created", "reopen": "reopened", "resolve": "resolved", "touch": "touched"}
        for c in changes:
            fid = c.finding_id or f"f-{len(self.findings)}"
            self.findings[c.fingerprint] = ExistingFinding(fid, c.to_status)
            if c.kind != "touch":
                self.history.append((fid, c.from_status, c.to_status))
            counts[names[c.kind]] += 1
        return counts

    def save_resources(self, org, account_id, resources):
        self.saved = list(resources)
        return len(resources)

    def finish(self, scan_id, status, *, progress=None, resources_seen=0, error_summary=None):
        self.status = status
        if progress is not None:
            self.progress = progress
        self.resources_seen, self.error_summary = resources_seen, error_summary

    def requeue_for_retry(self, scan_id, error_summary):
        self.status = "QUEUED"
        self.error_summary = error_summary


def good_inventory(account_ref, region):
    return InventoryResult(resources=[
        make_resource(rtype="AWS::EC2::Volume", key="vol-1", region=region, config={"Encrypted": False}),
        make_resource(rtype="AWS::EC2::Volume", key="vol-2", region=region, config={"Encrypted": True}),
    ])


def run(store, loader=good_inventory, max_attempts=3):
    return run_scan(store, "scan1", inventory_loader=loader, max_attempts=max_attempts)


def test_happy_path_succeeds_with_progress_and_events():
    s = FakeStore()
    r = run(s)
    assert r.action == "done" and s.status == "SUCCEEDED" and s.progress == 100
    assert s.resources_seen == 2 and len(s.saved) == 2
    keys = [k for k, _ in s.events]
    assert keys == ["inventory_started", "inventory_finished", "resources_saved",
                    "rules_evaluated", "findings_updated"]
    assert dict(s.events)["rules_evaluated"]["failing"] == 1  # the unencrypted volume
    assert dict(s.events)["findings_updated"]["created"] == 1
    assert len(s.findings) == 1 and s.history == [("f-0", None, "OPEN")]


def test_duplicate_queue_message_does_nothing():
    s = FakeStore()
    assert run(s).action == "done"
    saved_before, events_before = list(s.saved), len(s.events)
    second = run(s)  # same scan id delivered again (replay / crash recovery)
    assert second.action == "skipped"
    assert s.saved == saved_before and len(s.events) == events_before


def test_partial_inventory_gives_partial_status():
    def partial(account_ref, region):
        inv = good_inventory(account_ref, region)
        inv.errors["rds"] = "RuntimeError"
        return inv

    s = FakeStore()
    assert run(s, partial).action == "done"
    assert s.status == "PARTIAL" and "rds" in s.error_summary
    assert len(s.saved) == 2  # successful batch is still saved


def test_transient_error_is_retried_then_dead_lettered():
    def boom(account_ref, region):
        raise RuntimeError("password=hunter2 connection reset")

    s = FakeStore()
    first = run(s, boom, max_attempts=2)
    assert first.action == "retry" and first.retry_delay > 0 and s.status == "QUEUED"

    second = run(s, boom, max_attempts=2)  # attempt 2 == max -> terminal
    assert second.action == "dead" and s.status == "FAILED"
    assert "attempts" in s.error_summary


def test_error_messages_never_reach_the_database():
    def boom(account_ref, region):
        raise RuntimeError("password=hunter2")

    s = FakeStore()
    run(s, boom, max_attempts=1)
    stored = repr((s.error_summary, s.events))
    assert "hunter2" not in stored and "RuntimeError" in stored


def test_permanent_errors_are_not_retried():
    s = FakeStore(mode="REAL_READONLY")
    r = run(s)
    assert r.action == "dead" and s.status == "FAILED" and s.attempts == 1
    assert s.saved == []


def test_account_from_another_organization_is_rejected():
    s = FakeStore(account_exists=False)
    assert run(s).action == "dead" and s.status == "FAILED"


def test_cancel_before_inventory_stops_the_scan():
    s = FakeStore(cancel=True)
    r = run(s)
    assert r.action == "cancelled" and s.status == "CANCELLED" and s.saved == []


def test_backoff_grows_and_is_capped():
    no_jitter = lambda: 0.0  # noqa: E731
    assert [backoff_seconds(a, no_jitter) for a in (1, 2, 3)] == [2.0, 4.0, 8.0]
    assert backoff_seconds(20, no_jitter) == 30.0
    assert 2.0 <= backoff_seconds(1) < 3.0


def test_second_scan_creates_no_duplicate_finding_or_history():
    s = FakeStore()
    run(s)
    s.status = "QUEUED"  # a new scan job for the same account
    run(s)
    assert len(s.findings) == 1
    assert s.history == [("f-0", None, "OPEN")]  # still just one history entry
    assert [p for k, p in s.events if k == "findings_updated"][-1]["touched"] == 1


def test_applied_simulator_fix_resolves_the_finding_on_rescan():
    s = FakeStore()
    run(s)  # vol-1 is unencrypted -> finding opened
    assert s.history == [("f-0", None, "OPEN")]

    s.fixes = [("EBS_ENCRYPTION_ENABLED", "vol-1")]  # someone clicked "simulate fix"
    s.status = "QUEUED"
    run(s)
    assert s.history[-1] == ("f-0", "OPEN", "RESOLVED")
    assert [p for k, p in s.events if k == "findings_updated"][-1]["resolved"] == 1
