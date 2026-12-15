import { describe, expect, it } from "vitest";
import { computeTrend, trendDelta } from "@/lib/trend";

const SEV = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const day = (s: string) => new Date(`${s}T12:00:00Z`);
const now = day("2026-12-15");

describe("trend deltas", () => {
  it("only creation, resolve and reopen change the unresolved count", () => {
    expect(trendDelta({ from: null, to: "OPEN" })).toBe(1);
    expect(trendDelta({ from: "IN_PROGRESS", to: "RESOLVED" })).toBe(-1);
    expect(trendDelta({ from: "RESOLVED", to: "REOPENED" })).toBe(1);
    expect(trendDelta({ from: "OPEN", to: "OPEN" })).toBe(0);
    expect(trendDelta({ from: "OPEN", to: "ACCEPTED_RISK" })).toBe(0);
  });
});

describe("computeTrend", () => {
  const events = [
    { at: day("2026-11-01"), from: null, to: "OPEN", severity: "CRITICAL" }, // before the window
    { at: day("2026-12-10"), from: null, to: "OPEN", severity: "CRITICAL" },
    { at: day("2026-12-10"), from: null, to: "OPEN", severity: "HIGH" },
    { at: day("2026-12-12"), from: "OPEN", to: "RESOLVED", severity: "CRITICAL" },
    { at: day("2026-12-14"), from: "RESOLVED", to: "REOPENED", severity: "CRITICAL" },
    { at: day("2026-12-14"), from: "OPEN", to: "ACKNOWLEDGED", severity: "HIGH" },
  ];

  it("builds one value per day per severity, counting events before the window", () => {
    const t = computeTrend(events, 7, now, SEV);
    expect(t.dates[0]).toBe("2026-12-09");
    expect(t.dates[6]).toBe("2026-12-15");
    expect(t.series.CRITICAL).toEqual([1, 2, 2, 1, 1, 2, 2]);
    expect(t.series.HIGH).toEqual([0, 1, 1, 1, 1, 1, 1]);
    expect(t.series.LOW).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("never goes below zero, even with incomplete history", () => {
    const t = computeTrend([{ at: day("2026-12-15"), from: "OPEN", to: "RESOLVED", severity: "LOW" }], 2, now, SEV);
    expect(t.series.LOW).toEqual([0, 0]);
  });
});
