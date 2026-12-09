// Simple in-memory sliding-window limiter. Fine for one local server process.
// (A shared Redis-based limiter replaces this when you run several instances.)
const hits = new Map<string, number[]>();

/** Returns true if the action is allowed, false if the limit is exceeded. */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (hits.size > 10_000) hits.clear(); // crude memory bound
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function resetRateLimits(): void {
  hits.clear();
}
