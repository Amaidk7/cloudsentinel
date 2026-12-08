"""Seed Moto with synthetic AWS resources, scan them, and save the inventory as JSON.

Run from apps/scanner:   python scripts/export_inventory.py
Output: infra/seed/demo_inventory.json  (loaded into PostgreSQL by `npm run db:seed`)
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from moto import mock_aws  # noqa: E402

from cloudsentinel.adapters.moto_adapter import MotoAwsAdapter  # noqa: E402
from cloudsentinel.demo_fixtures import (  # noqa: E402
    DEMO_ACCOUNT_REF, DEMO_REGION, seed_demo_account, use_fake_credentials,
)
from cloudsentinel.engine import evaluate_resources  # noqa: E402
from cloudsentinel.rules import FAIL  # noqa: E402


def main() -> int:
    use_fake_credentials()
    with mock_aws():
        seed_demo_account(DEMO_REGION)
        inventory = MotoAwsAdapter().list_resources(DEMO_ACCOUNT_REF, DEMO_REGION)

    out_file = ROOT / "infra" / "seed" / "demo_inventory.json"
    out_file.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "accountRef": DEMO_ACCOUNT_REF,
        "region": DEMO_REGION,
        "complete": inventory.complete,
        "errors": inventory.errors,
        "resources": sorted(inventory.resources, key=lambda r: (r["type"], r["key"])),
    }
    out_file.write_text(json.dumps(payload, indent=2, sort_keys=True), encoding="utf-8")

    print(f"Saved {len(inventory.resources)} resources to {out_file}")
    for rtype, n in sorted(Counter(r["type"] for r in inventory.resources).items()):
        print(f"  {n:>2}  {rtype}")
    if inventory.errors:
        print("\nWARNING - some services failed:", inventory.errors)

    evals = evaluate_resources(inventory.resources, provider="aws", account_id=DEMO_ACCOUNT_REF)
    fails = [e for e in evals if e.result.outcome == FAIL]
    print(f"\nRules found {len(fails)} issues in the simulated account.")
    return 1 if inventory.errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
