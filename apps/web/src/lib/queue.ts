import Redis from "ioredis";

// Must match apps/scanner/cloudsentinel/worker/queue.py
export const SCAN_QUEUE_KEY = "cs:scan_queue";

const globalForRedis = globalThis as unknown as { __csRedis?: Redis };

function client(): Redis {
  if (!globalForRedis.__csRedis) {
    const r = new Redis(process.env.REDIS_URL ?? "redis://localhost:63791", {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
    });
    r.on("error", () => {
      /* connection problems are handled where we enqueue */
    });
    globalForRedis.__csRedis = r;
  }
  return globalForRedis.__csRedis;
}

/**
 * Put a scan id on the queue. Returns false if Redis is unreachable.
 * That is OK: the scan is already saved in PostgreSQL as QUEUED, and the worker's
 * reconcile step re-queues it when Redis is back. PostgreSQL is the source of truth.
 */
export async function enqueueScan(scanId: string): Promise<boolean> {
  try {
    await Promise.race([
      client().lpush(SCAN_QUEUE_KEY, scanId),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500)),
    ]);
    return true;
  } catch {
    console.error("[queue] Redis unavailable; scan stays QUEUED in the database.");
    return false;
  }
}
