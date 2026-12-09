"""Turn scan evaluations into finding changes. Pure logic: easy to test, no database."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional

from ..engine import Evaluation
from ..rules import FAIL, PASS, REGISTRY
from .lifecycle import OPEN, REOPENED, RESOLVED, apply_scan_result


@dataclass(frozen=True)
class ExistingFinding:
    id: str
    status: str


@dataclass(frozen=True)
class FindingChange:
    kind: str  # "create" | "reopen" | "resolve" | "touch"
    fingerprint: str
    finding_id: Optional[str]  # None for "create"
    from_status: Optional[str]
    to_status: str
    resource_id: str
    resource_key: str
    rule_key: str
    rule_version: int
    severity: str
    title: str
    remediation: str
    evidence: dict[str, Any] = field(default_factory=dict)
    note: str = ""


def plan_finding_changes(
    evaluations: list[Evaluation],
    existing: dict[str, ExistingFinding],
    resource_ids: dict[tuple[str, str], str],
) -> list[FindingChange]:
    """Compare this scan with what is stored.

    One finding per fingerprint (account + resource + rule). Repeated scans therefore
    update the same row instead of creating duplicates.
    """
    changes: list[FindingChange] = []
    seen: set[str] = set()

    for ev in evaluations:
        res = ev.result
        if res.outcome not in (FAIL, PASS) or ev.fingerprint in seen:
            continue  # UNKNOWN / NOT_APPLICABLE never create or resolve anything
        seen.add(ev.fingerprint)

        resource_id = resource_ids.get((ev.resource_type, ev.resource_key))
        if resource_id is None:
            continue  # resource was not stored; nothing to attach a finding to

        found = existing.get(ev.fingerprint)
        new_status = apply_scan_result(found.status if found else None, res.outcome)
        title = REGISTRY[res.rule_key].title

        common = dict(
            fingerprint=ev.fingerprint,
            resource_id=resource_id,
            resource_key=ev.resource_key,
            rule_key=res.rule_key,
            rule_version=res.rule_version,
            severity=res.severity,
            title=title,
            remediation=res.remediation,
            evidence=res.evidence,
        )

        if res.outcome == FAIL:
            if found is None:
                changes.append(FindingChange(
                    kind="create", finding_id=None, from_status=None, to_status=OPEN,
                    note="Detected by scan.", **common))
            elif new_status == REOPENED:
                changes.append(FindingChange(
                    kind="reopen", finding_id=found.id, from_status=found.status, to_status=REOPENED,
                    note="The issue was detected again by a later scan.", **common))
            else:
                changes.append(FindingChange(
                    kind="touch", finding_id=found.id, from_status=found.status, to_status=found.status,
                    **common))
        elif new_status == RESOLVED and found is not None:
            changes.append(FindingChange(
                kind="resolve", finding_id=found.id, from_status=found.status, to_status=RESOLVED,
                note="Verified: the rule passed on a re-scan.", **common))

    return changes


def summarize(changes: list[FindingChange]) -> dict[str, int]:
    counts = {"created": 0, "reopened": 0, "resolved": 0, "touched": 0}
    names = {"create": "created", "reopen": "reopened", "resolve": "resolved", "touch": "touched"}
    for c in changes:
        counts[names[c.kind]] += 1
    return counts
