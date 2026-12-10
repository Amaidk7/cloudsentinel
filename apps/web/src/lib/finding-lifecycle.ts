import type { FindingStatus } from "@/lib/finding-types";

/**
 * Moves a PERSON may make. Note what is missing: nobody can set RESOLVED by hand.
 * RESOLVED (and REOPENED) are set only by a scan that verifies the change.
 * Keep in sync with apps/scanner/cloudsentinel/findings/lifecycle.py
 */
export const MANUAL_ALLOWED: Record<FindingStatus, FindingStatus[]> = {
  OPEN: ["ACKNOWLEDGED", "IN_PROGRESS", "ACCEPTED_RISK"],
  ACKNOWLEDGED: ["IN_PROGRESS", "ACCEPTED_RISK"],
  IN_PROGRESS: ["ACCEPTED_RISK"],
  REOPENED: ["ACKNOWLEDGED", "IN_PROGRESS", "ACCEPTED_RISK"],
  RESOLVED: [],
  ACCEPTED_RISK: ["OPEN"], // withdraw the acceptance
};

export function canTransition(from: FindingStatus, to: FindingStatus): boolean {
  return MANUAL_ALLOWED[from]?.includes(to) ?? false;
}

/** States in which someone can still work on the problem. */
export const WORKABLE: FindingStatus[] = ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED"];
