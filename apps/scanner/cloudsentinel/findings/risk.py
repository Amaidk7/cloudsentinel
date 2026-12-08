"""Transparent risk score. This is NOT an industry-standard score."""
from __future__ import annotations

from typing import Optional

WEIGHTS = {
    "exposure": 0.35,
    "resource_criticality": 0.30,
    "control_severity": 0.20,
    "business_context": 0.15,
}


def risk_score(*, exposure: Optional[float], resource_criticality: Optional[float],
               control_severity: Optional[float], business_context: Optional[float]) -> Optional[int]:
    """Inputs are 0-100. Returns None ('insufficient context') if any input is unknown."""
    inputs = {
        "exposure": exposure,
        "resource_criticality": resource_criticality,
        "control_severity": control_severity,
        "business_context": business_context,
    }
    if any(v is None for v in inputs.values()):
        return None
    for name, v in inputs.items():
        if not 0 <= v <= 100:
            raise ValueError(f"{name} must be between 0 and 100")
    total = sum(WEIGHTS[name] * v for name, v in inputs.items())
    return min(100, round(total))
