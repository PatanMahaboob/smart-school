import { hasRedis, redis } from "./redis";
import { tooMany } from "./errors";
import { logger } from "./logger";

const memory = new Map<string, { count: number; resetAt: number }>();

/** Fixed-window limiter backed by Redis, with an in-process fallback if Redis is down. */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  if (process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT) return;
  const k = `rl:${key}`;
  try {
    if (!hasRedis()) throw new Error("no redis");
    const r = redis();
    const n = await r.incr(k);
    if (n === 1) await r.expire(k, windowSec);
    if (n > limit) throw tooMany();
  } catch (e) {
    if ((e as { code?: string }).code === "RATE_LIMITED") throw e;
    if (hasRedis()) logger.warn("rate limiter falling back to memory", { error: String(e) });
    const now = Date.now();
    const cur = memory.get(k);
    if (!cur || cur.resetAt < now) memory.set(k, { count: 1, resetAt: now + windowSec * 1000 });
    else if (++cur.count > limit) throw tooMany();
  }
}
