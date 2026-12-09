import { readFileSync } from "node:fs";
import path from "node:path";
import { AppError } from "./errors";

export interface DemoInventory {
  accountRef: string;
  region: string;
  resources: {
    type: string;
    key: string;
    region: string;
    config: Record<string, unknown>;
    tags: Record<string, string>;
    fingerprint: string;
  }[];
}

export function loadDemoInventory(): DemoInventory {
  const file = path.resolve(process.cwd(), "../../infra/seed/demo_inventory.json");
  try {
    return JSON.parse(readFileSync(file, "utf8")) as DemoInventory;
  } catch {
    throw new AppError(
      500,
      "DEMO_DATA_MISSING",
      "Demo data is missing. Run `python scripts/export_inventory.py` in apps/scanner.",
    );
  }
}
