"""Runs every applicable rule against normalized resources."""
from __future__ import annotations

from dataclasses import dataclass

from .findings.fingerprint import finding_fingerprint
from .rules import NOT_APPLICABLE, REGISTRY, RuleResult


@dataclass(frozen=True)
class Evaluation:
    resource_type: str
    resource_key: str
    fingerprint: str
    result: RuleResult


def evaluate_resources(resources: list[dict], *, provider: str, account_id: str) -> list[Evaluation]:
    """Evaluate all rules. NOT_APPLICABLE results are dropped (rule does not target that type)."""
    out: list[Evaluation] = []
    for res in resources:
        for rule in REGISTRY.values():
            result = rule.evaluate(res)
            if result.outcome == NOT_APPLICABLE:
                continue
            out.append(
                Evaluation(
                    resource_type=res.get("type", ""),
                    resource_key=res.get("key", ""),
                    fingerprint=finding_fingerprint(
                        provider, account_id, res.get("type", ""), res.get("key", ""), rule.key
                    ),
                    result=result,
                )
            )
    return out
