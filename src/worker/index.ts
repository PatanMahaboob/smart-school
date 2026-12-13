/* Background worker: `npm run worker`. Runs separately from the web process. */
import { Worker } from "bullmq";
import { redis } from "@/server/redis";
import { queue, NOTIFICATION_QUEUE, SCHEDULER_QUEUE } from "@/server/queue";
import { processNotification } from "@/server/notifications/engine";
import { minuteTick, feeTick, reconcileTick, retentionTick } from "@/server/jobs";
import { logger } from "@/server/logger";

async function main() {
  const connection = redis();

  // Delivery worker: rate-limited to respect WhatsApp Cloud API throughput limits.
  const notifications = new Worker(
    NOTIFICATION_QUEUE,
    async (job) => processNotification(job.data.id as string),
    { connection, concurrency: 5, limiter: { max: 20, duration: 1000 } },
  );

  const jobs: Record<string, () => Promise<unknown>> = { minute: minuteTick, fees: feeTick, reconcile: reconcileTick, retention: retentionTick };
  const scheduler = new Worker(SCHEDULER_QUEUE, async (job) => jobs[job.name]?.(), { connection, concurrency: 1 });

  const q = queue(SCHEDULER_QUEUE);
  await q.upsertJobScheduler("minute", { every: 60_000 }, { name: "minute" });
  await q.upsertJobScheduler("fees", { every: 60 * 60_000 }, { name: "fees" });
  await q.upsertJobScheduler("reconcile", { every: 30 * 60_000 }, { name: "reconcile" });
  await q.upsertJobScheduler("retention", { pattern: "30 2 * * *", tz: "Asia/Kolkata" }, { name: "retention" });

  for (const w of [notifications, scheduler]) {
    w.on("failed", (job, err) => logger.error("job failed", { queue: w.name, job: job?.name, id: job?.id, error: err.message }));
  }
  logger.info("worker started", { queues: [NOTIFICATION_QUEUE, SCHEDULER_QUEUE] });
  // Run once at start so a restarted worker catches up immediately.
  await minuteTick().catch((e) => logger.error("initial tick failed", { error: String(e) }));

  const stop = async () => {
    await Promise.all([notifications.close(), scheduler.close()]);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  logger.error("worker crashed", { error: String(e) });
  process.exit(1);
});
