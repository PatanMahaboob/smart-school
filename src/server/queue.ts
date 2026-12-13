import { Queue } from "bullmq";
import { after } from "next/server";
import { env } from "./env";
import { hasRedis, redis } from "./redis";
import { logger } from "./logger";

export const NOTIFICATION_QUEUE = "notifications";
export const SCHEDULER_QUEUE = "scheduler";

const g = globalThis as unknown as { __queues?: Record<string, Queue>; __lastTick?: number };

export function queue(name: string) {
  g.__queues ??= {};
  if (!g.__queues[name]) g.__queues[name] = new Queue(name, { connection: redis() });
  return g.__queues[name];
}

/** Run work after the response is sent (serverless-safe); falls back to a detached promise outside a request. */
export function runAfterResponse(label: string, fn: () => Promise<unknown>) {
  const task = () => fn().catch((e) => logger.error(`${label} failed`, { error: String(e) }));
  try {
    after(task);
  } catch {
    void task();
  }
}

/**
 * Enqueue a notification for delivery at `at`. Job id = notification id (+attempt) so repeated
 * enqueues are idempotent. The database stays the source of truth: if Redis is unavailable the
 * minute sweeper (worker, or /api/cron/minute without a worker) still picks up due PENDING rows.
 *
 * Without Redis (serverless), a notification that is already due is delivered right after the
 * current response; later ones are delivered by the sweeper.
 */
export async function enqueueNotification(id: string, at: Date, attempt = 0) {
  if (env().DISABLE_QUEUE === "1") return;
  if (!hasRedis()) {
    if (at.getTime() <= Date.now() + 5_000) {
      runAfterResponse("inline notification", async () => {
        const { processNotification } = await import("./notifications/engine");
        await processNotification(id);
      });
    }
    return;
  }
  try {
    await queue(NOTIFICATION_QUEUE).add(
      "send",
      { id },
      { jobId: `${id}-${attempt}`, delay: Math.max(0, at.getTime() - Date.now()), removeOnComplete: 1000, removeOnFail: 5000 },
    );
  } catch (e) {
    logger.warn("enqueue failed; sweeper will pick it up", { id, error: String(e) });
  }
}

/**
 * No-worker mode only: piggy-back the minute sweep on API traffic, at most once a minute per
 * instance, so scheduled announcements and due/retrying notifications go out even on plans
 * where cron runs only daily.
 */
export function maybeOpportunisticTick() {
  if (hasRedis() || env().DISABLE_QUEUE === "1") return;
  const now = Date.now();
  if (g.__lastTick && now - g.__lastTick < 60_000) return;
  g.__lastTick = now;
  runAfterResponse("opportunistic tick", async () => {
    const { minuteTick } = await import("./jobs");
    await minuteTick();
  });
}
