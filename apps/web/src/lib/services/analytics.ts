import { prisma } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/context";
import { OPEN_STATUSES, SEVERITIES } from "@/lib/finding-types";
import { findingScope } from "@/lib/services/findings";
import { assertCan } from "@/lib/services/guard";
import { computeTrend } from "@/lib/trend";

export const TREND_DAYS = 30;

export async function getAnalytics(ctx: AuthContext) {
  assertCan(ctx.role, "dashboard:read");
  const base = findingScope(ctx); // same visibility rules as the findings list
  const now = new Date();

  const [events, topRules, resolved] = await Promise.all([
    prisma.findingHistory.findMany({
      where: { finding: base },
      orderBy: { createdAt: "asc" },
      take: 20_000, // safety bound; a real system would pre-aggregate daily
      select: { createdAt: true, fromStatus: true, toStatus: true, finding: { select: { severity: true } } },
    }),
    prisma.finding.groupBy({
      by: ["ruleKey", "title"],
      where: { AND: [base, { status: { in: [...OPEN_STATUSES] } }] },
      _count: { _all: true },
      orderBy: { _count: { ruleKey: "desc" } },
      take: 5,
    }),
    prisma.finding.findMany({
      where: { AND: [base, { status: "RESOLVED" }, { resolvedAt: { not: null } }] },
      orderBy: { resolvedAt: "desc" },
      take: 500,
      select: { firstSeenAt: true, resolvedAt: true },
    }),
  ]);

  const durations = resolved.map((r) => r.resolvedAt!.getTime() - r.firstSeenAt.getTime());
  return {
    days: TREND_DAYS,
    trend: computeTrend(
      events.map((e) => ({ at: e.createdAt, from: e.fromStatus, to: e.toStatus, severity: e.finding.severity })),
      TREND_DAYS,
      now,
      SEVERITIES,
    ),
    topRules: topRules.map((r) => ({ ruleKey: r.ruleKey, title: r.title, count: r._count._all })),
    resolvedCount: resolved.length,
    avgTimeToFixMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
  };
}
