"""Finding state machine. Every change is validated here, then logged by the caller."""
from __future__ import annotations

from typing import Optional

OPEN, ACK, PROGRESS = "OPEN", "ACKNOWLEDGED", "IN_PROGRESS"
RESOLVED, REOPENED, ACCEPTED = "RESOLVED", "REOPENED", "ACCEPTED_RISK"

ALLOWED: dict[str, set[str]] = {
    OPEN: {ACK, PROGRESS, ACCEPTED},
    ACK: {PROGRESS, ACCEPTED},
    PROGRESS: {RESOLVED, ACCEPTED},
    RESOLVED: {REOPENED},
    REOPENED: {ACK, PROGRESS, ACCEPTED},
    ACCEPTED: {OPEN},  # e.g. when the acceptance expires
}


class InvalidTransition(Exception):
    pass


def transition(current: str, target: str, *, verified: bool = False,
               reason: Optional[str] = None, approver: Optional[str] = None) -> str:
    if target not in ALLOWED.get(current, set()):
        raise InvalidTransition(f"{current} -> {target} is not allowed")
    if target == RESOLVED and not verified:
        raise InvalidTransition("RESOLVED requires a passing re-scan (verified=True)")
    if target == ACCEPTED and not (reason and approver):
        raise InvalidTransition("ACCEPTED_RISK requires a reason and an approver")
    return target


# ---------------------------------------------------------------------------
# What a SCAN is allowed to do to a finding (people use `transition` above).
# ---------------------------------------------------------------------------
OPEN_STATES = {OPEN, ACK, PROGRESS, REOPENED}


def apply_scan_result(existing_status: Optional[str], outcome: str) -> Optional[str]:
    """Return the new status a scan result implies, or None for 'no status change'.

    FAIL  + no finding yet        -> OPEN        (new finding)
    FAIL  + RESOLVED              -> REOPENED    (the problem came back)
    FAIL  + any other status      -> None        (still broken; keep the workflow status)
    PASS  + OPEN/ACK/PROGRESS/REOPENED -> RESOLVED (verified fixed by this scan)
    PASS  + anything else         -> None        (ACCEPTED_RISK stays visible, not "fixed")
    other outcomes (UNKNOWN, NOT_APPLICABLE) -> None: missing data never resolves anything.
    """
    if outcome == "FAIL":
        if existing_status is None:
            return OPEN
        if existing_status == RESOLVED:
            return REOPENED
        return None
    if outcome == "PASS":
        if existing_status in OPEN_STATES:
            return RESOLVED
        return None
    return None
