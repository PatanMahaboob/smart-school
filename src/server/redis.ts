import IORedis from "ioredis";
import { env } from "./env";

const g = globalThis as unknown as { __redis?: IORedis };

/** Redis is optional (e.g. on Vercel): without it the app runs in "no-worker" mode. */
export function hasRedis() {
  return !!env().REDIS_URL;
}

export function redis(): IORedis {
  const url = env().REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set");
  if (!g.__redis) {
    g.__redis = new IORedis(url, { maxRetriesPerRequest: null, lazyConnect: false });
    g.__redis.on("error", () => {}); // surfaced by callers; avoid unhandled event crashes
  }
  return g.__redis;
}
