"""The scan pipeline. Talks only to a JobStore, so it can be tested without a database."""
from __future__ import annotations

import random
from typing import Any, Callable, Optional

from ..adapters.provider_interface import InventoryResult
from ..engine import evaluate_resources
from ..findings.reconcile import plan_finding_changes
from ..simulator_fixes import apply_fixes
from ..rules import FAIL, UNKNOWN
from .jlog import log
from .models import (
    CANCELLED, FAILED, PARTIAL, SUCCEEDED, JobStore, PermanentScanError, RunResult,
)

InventoryLoader = Callable[[str, str], InventoryResult]

# Account-level checks must never be skipped just because a resource fingerprint is unchanged.
ALWAYS_EVALUATE_TYPES = {"AWS::Account"}


def select_for_evaluation(resources: list[dict], evaluated: dict[tuple[str, str], str],
                          incremental: bool) -> tuple[list[dict], list[dict]]:
    """Split resources into (to_evaluate, unchanged).

    FULL scans evaluate everything. INCREMENTAL scans skip a resource only if it was already
    evaluated with exactly this configuration (same fingerprint).
    """
    if not incremental:
        return list(resources), []
    changed, unchanged = [], []
    for r in resources:
        same = evaluated.get((r["type"], r["key"])) == r["fingerprint"]
        if same and r["type"] not in ALWAYS_EVALUATE_TYPES:
            unchanged.append(r)
        else:
            changed.append(r)
    return changed, unchanged


def backoff_seconds(attempt: int, rand: Callable[[], float] = random.random) -> float:
    """Exponential backoff with jitter: ~2s, ~4s, ~8s ... capped at 30s."""
    return min(30.0, float(2 ** attempt)) + rand()


def run_scan(
    store: JobStore,
    scan_id: str,
    *,
    inventory_loader: InventoryLoader,
    max_attempts: int = 3,
) -> RunResult:
    # Atomic claim: only ONE worker can move QUEUED -> RUNNING. A duplicate queue message
    # (replay, crash recovery) finds the job already claimed and does nothing.
    job = store.claim(scan_id)
    if job is None:
        return RunResult("skipped", reason="not queued")

    log("scan_claimed", scan_id=job.id, organization_id=job.organization_id, attempt=job.attempts)

    def cancelled() -> bool:
        if store.is_cancel_requested(scan_id):
            store.add_event(scan_id, "cancelled", {})
            store.finish(scan_id, CANCELLED)
            log("scan_cancelled", scan_id=scan_id)
            return True
        return False

    try:
        # The job row says which organization it belongs to; the account must belong to it too.
        account = store.get_account(job.organization_id, job.cloud_account_id)
        if account is None:
            raise PermanentScanError("Cloud account not found in this organization.")
        if account.mode != "SIMULATED":
            raise PermanentScanError("Only simulated accounts can be scanned in this version.")

        store.set_progress(scan_id, 10)
        store.add_event(scan_id, "inventory_started", {"region": job.region, "attempt": job.attempts})
        if cancelled():
            return RunResult("cancelled")

        inventory = inventory_loader(account.external_ref, job.region)

        migrate_resource_keys = getattr(
            store, "migrate_simulator_resource_keys", None
        )

        if migrate_resource_keys is not None:
            migrated = migrate_resource_keys(
                job.cloud_account_id,
                "aws",
                account.external_ref,
                inventory.resources,
            )

            if migrated:
                store.add_event(
                    scan_id,
                    "resource_keys_migrated",
                    {"count": migrated},
                )

        # Demo only: fixes people "applied" in the simulated cloud (see simulator_fixes.py).
        # Demo only: fixes people "applied" in the simulated cloud (see simulator_fixes.py).
        fixes = store.load_simulator_fixes(job.cloud_account_id)
        if fixes:
            inventory.resources = apply_fixes(inventory.resources, fixes)
        store.set_progress(scan_id, 50)
        store.add_event(scan_id, "inventory_finished", {
            "resources": len(inventory.resources),
            "failed_services": sorted(inventory.errors),  # service names + error types only
        })
        if cancelled():
            return RunResult("cancelled")

        # Read BEFORE saving: which configuration did we last finish evaluating for each resource?
        evaluated_before = store.load_evaluated_fingerprints(job.cloud_account_id)
        saved = store.save_resources(job.organization_id, job.cloud_account_id, inventory.resources)
        store.set_progress(scan_id, 70)
        store.add_event(scan_id, "resources_saved", {"count": saved})
        if cancelled():
            return RunResult("cancelled")

        to_evaluate, unchanged = select_for_evaluation(
            inventory.resources, evaluated_before, incremental=(job.scan_mode == "INCREMENTAL")
        )
        evaluations = evaluate_resources(
            to_evaluate, provider="aws", account_id=account.external_ref
        )
        failing = [e for e in evaluations if e.result.outcome == FAIL]
        unknown = [e for e in evaluations if e.result.outcome == UNKNOWN]
        by_severity: dict[str, int] = {}
        for e in failing:
            by_severity[e.result.severity] = by_severity.get(e.result.severity, 0) + 1
        store.set_progress(scan_id, 85)
        store.add_event(scan_id, "rules_evaluated", {
            "checks": len(evaluations),
            "failing": len(failing),
            "unknown": len(unknown),
            "by_severity": by_severity,
            "mode": job.scan_mode,
            "evaluated_resources": len(to_evaluate),
            "skipped_unchanged": len(unchanged),
        })
        if cancelled():
            return RunResult("cancelled")

        # Compare with stored findings (one row per fingerprint) and apply only the differences,
        # in ONE database transaction together with history and audit rows.
        expired = store.expire_accepted_risks(job.organization_id, job.cloud_account_id)
        if expired:
            store.add_event(scan_id, "acceptances_expired", {"count": expired})
        existing = store.load_findings(job.organization_id, job.cloud_account_id)
        resource_ids = store.resource_ids(job.cloud_account_id)
        changes = plan_finding_changes(evaluations, existing, resource_ids)
        evaluated_ids = [resource_ids[(r["type"], r["key"])] for r in to_evaluate if (r["type"], r["key"]) in resource_ids]
        unchanged_ids = [resource_ids[(r["type"], r["key"])] for r in unchanged if (r["type"], r["key"]) in resource_ids]
        # One transaction: finding changes + "these resources are now evaluated" + last_seen for skipped ones.
        summary_counts = store.apply_finding_changes(
            job.organization_id, job.cloud_account_id, scan_id, changes, evaluated_ids, unchanged_ids
        )

        # Only a COMPLETE inventory (no failed service, at least one resource) can prove that
        # something disappeared. A partial scan must never mark resources as missing.
        if inventory.complete and inventory.resources:
            missing = store.mark_missing_resources(
                job.organization_id, job.cloud_account_id,
                [(r["type"], r["key"]) for r in inventory.resources],
            )
            if missing["missing"]:
                store.add_event(scan_id, "resources_missing", missing)
        store.set_progress(scan_id, 95)
        store.add_event(scan_id, "findings_updated", summary_counts)

        status = SUCCEEDED if inventory.complete else PARTIAL
        summary = None if inventory.complete else "Some services could not be read: " + ", ".join(sorted(inventory.errors))
        store.finish(scan_id, status, progress=100, resources_seen=saved, error_summary=summary)
        log("scan_finished", scan_id=scan_id, status=status)
        return RunResult("done")

    except PermanentScanError as exc:
        store.add_event(scan_id, "failed", {"reason": str(exc)})
        store.finish(scan_id, FAILED, error_summary=str(exc))
        log("scan_failed_permanently", scan_id=scan_id, reason=str(exc))
        return RunResult("dead", reason=str(exc))

    except Exception as exc:  # transient problem: retry a bounded number of times
        # Only the exception TYPE is stored. Messages may contain sensitive details.
        error_type = type(exc).__name__
        if job.attempts < max_attempts:
            delay = backoff_seconds(job.attempts)
            store.requeue_for_retry(scan_id, f"Attempt {job.attempts} failed ({error_type}). Retrying.")
            store.add_event(scan_id, "retry_scheduled", {"attempt": job.attempts, "delay_seconds": round(delay, 1)})
            log("scan_retry", scan_id=scan_id, attempt=job.attempts, delay=round(delay, 1), error_type=error_type)
            return RunResult("retry", retry_delay=delay, reason=error_type)
        reason = f"Failed after {job.attempts} attempts ({error_type})."
        store.add_event(scan_id, "dead_letter", {"attempts": job.attempts, "error_type": error_type})
        store.finish(scan_id, FAILED, error_summary=reason)
        log("scan_dead_letter", scan_id=scan_id, attempt=job.attempts, error_type=error_type)
        return RunResult("dead", reason=reason)
