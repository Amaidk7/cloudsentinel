from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class InventoryResult:
    """What an adapter returns.

    `errors` maps a service name to an error type, e.g. {"rds": "ClientError"}.
    If errors is not empty the inventory is PARTIAL: callers must NOT mark
    missing resources as deleted (see blueprint section 12).
    """

    resources: list[dict] = field(default_factory=list)
    errors: dict[str, str] = field(default_factory=dict)

    @property
    def complete(self) -> bool:
        return not self.errors


class CloudProviderAdapter:
    def list_resources(self, account_ref: str, region: str) -> InventoryResult:
        raise NotImplementedError
