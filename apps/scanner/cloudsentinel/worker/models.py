"""Shared types for the worker. No database or Redis imports here (keeps tests simple)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional, Protocol

from ..findings.reconcile import ExistingFinding, FindingChange

# ScanStatus values (must match the Prisma enum)
QUEUED, RUNNING, SUCCEEDED, PARTIAL, FAILED, CANCELLED = (
    "QUEUED", "RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED",
)


class PermanentScanError(Exception):
    """A failure that retrying cannot fix (bad account, unsupported mode...)."""


@dataclass(frozen=True)
class ScanJobRow:
    id: str
    organization_id: str
    cloud_account_id: str
    region: str
    scan_mode: str
    attempts: int  # includes the current attempt


@dataclass(frozen=True)
class Account:
    id: str
    organization_id: str
    display_name: str
    external_ref: str
    mode: str
    provider: str


@dataclass(frozen=True)
class RunResult:
    action: str  # "skipped" | "done" | "retry" | "dead" | "cancelled"
    retry_delay: float = 0.0
    reason: str = ""


class JobStore(Protocol):
    def claim(self, scan_id: str) -> Optional[ScanJobRow]: ...
    def get_account(self, organization_id: str, account_id: str) -> Optional[Account]: ...
    def set_progress(self, scan_id: str, progress: int) -> None: ...
    def add_event(self, scan_id: str, key: str, payload: dict[str, Any]) -> None: ...
    def is_cancel_requested(self, scan_id: str) -> bool: ...
    def load_evaluated_fingerprints(self, account_id: str) -> dict[tuple[str, str], str]: ...
    def mark_missing_resources(self, organization_id: str, account_id: str,
                               seen: list[tuple[str, str]]) -> dict[str, int]: ...
    def load_simulator_fixes(self, account_id: str) -> list[tuple[str, str]]: ...
    def expire_accepted_risks(self, organization_id: str, account_id: str) -> int: ...
    def resource_ids(self, account_id: str) -> dict[tuple[str, str], str]: ...
    def load_findings(self, organization_id: str, account_id: str) -> dict[str, ExistingFinding]: ...
    def apply_finding_changes(self, organization_id: str, account_id: str, scan_id: str,
                              changes: list[FindingChange], evaluated_resource_ids: list[str],
                              unchanged_resource_ids: list[str]) -> dict[str, int]: ...
    def save_resources(self, organization_id: str, account_id: str, resources: list[dict]) -> int: ...
    def finish(self, scan_id: str, status: str, *, progress: Optional[int] = None,
               resources_seen: int = 0, error_summary: Optional[str] = None) -> None: ...
    def requeue_for_retry(self, scan_id: str, error_summary: str) -> None: ...
