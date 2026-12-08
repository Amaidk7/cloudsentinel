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
