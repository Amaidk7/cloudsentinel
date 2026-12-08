"""Rule building blocks.

A *resource* is a normalized dict:
    {"type": "AWS::S3::Bucket", "key": "my-bucket", "config": {...}}

A rule looks only at resource["config"]. It never calls the network or the
database, so the same input always gives the same result.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, Optional

# Outcomes
PASS = "PASS"
FAIL = "FAIL"
NOT_APPLICABLE = "NOT_APPLICABLE"
UNKNOWN = "UNKNOWN"  # data missing or malformed -> never silently PASS

CheckReturn = tuple  # (outcome, evidence) or (outcome, evidence, severity_override)


@dataclass(frozen=True)
class RuleResult:
    rule_key: str
    rule_version: int
    outcome: str
    severity: str
    evidence: dict[str, Any]
    remediation: str


@dataclass(frozen=True)
class SecurityRule:
    key: str
    version: int
    title: str
    resource_type: str
    severity: str  # default severity
    remediation: str
    check: Callable[[dict], CheckReturn] = field(repr=False)

    def evaluate(self, resource: Any) -> RuleResult:
        if not isinstance(resource, dict):
            return self._result(UNKNOWN, {"reason": "resource is not an object"})
        if resource.get("type") != self.resource_type:
            return self._result(NOT_APPLICABLE, {})
        config = resource.get("config")
        if not isinstance(config, dict):
            return self._result(UNKNOWN, {"reason": "resource has no config"})
        try:
            returned = self.check(config)
        except Exception as exc:  # malformed data must not crash a scan
            return self._result(UNKNOWN, {"reason": f"check error: {type(exc).__name__}"})
        outcome, evidence = returned[0], returned[1]
        severity = returned[2] if len(returned) > 2 and returned[2] else self.severity
        return self._result(outcome, evidence, severity)

    def _result(self, outcome: str, evidence: dict, severity: Optional[str] = None) -> RuleResult:
        remediation = self.remediation if outcome == FAIL else (
            "No change required." if outcome == PASS else ""
        )
        return RuleResult(
            rule_key=self.key,
            rule_version=self.version,
            outcome=outcome,
            severity=severity or self.severity,
            evidence=evidence,
            remediation=remediation,
        )


REGISTRY: dict[str, SecurityRule] = {}


def rule(
    *,
    key: str,
    title: str,
    resource_type: str,
    severity: str,
    remediation: str,
    version: int = 1,
):
    """Decorator that registers a check function as a SecurityRule."""

    def decorator(fn: Callable[[dict], CheckReturn]) -> SecurityRule:
        if key in REGISTRY:
            raise ValueError(f"duplicate rule key: {key}")
        r = SecurityRule(key, version, title, resource_type, severity, remediation, fn)
        REGISTRY[key] = r
        return r

    return decorator
