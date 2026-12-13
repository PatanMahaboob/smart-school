import { db } from "../db";
import { logger } from "../logger";
import { dispatchDue } from "../notifications/engine";
import { publishDueAnnouncements } from "../services/announcements";
import { applyLateFees, scheduleFeeReminders } from "../services/fees";
import { reconcilePendingPayments } from "../payments/razorpay";
import { todayInTz } from "../school";

/** Every minute: deliver anything due (safety net for the delayed BullMQ jobs) + scheduled announcements. */
export async function minuteTick() {
  const published = await publishDueAnnouncements();
  const dispatched = await dispatchDue();
  return { published, dispatched };
}

/** Hourly (idempotent): late fees and fee reminders per school, in each school's own timezone. */
export async function feeTick() {
  const schools = await db.school.findMany({ where: { isActive: true, deletedAt: null } });
  const out: Record<string, unknown> = {};
  for (const s of schools) {
    const today = todayInTz(s.timezone);
    out[s.code] = { lateFees: await applyLateFees(s.id, today), reminders: await scheduleFeeReminders(s.id, today) };
  }
  return out;
}

export async function reconcileTick() {
  const schools = await db.school.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true } });
  for (const s of schools) await reconcilePendingPayments(s.id);
}

/** Daily: data retention (DPDP minimisation) — expired sessions/tokens, old delivery logs. */
export async function retentionTick() {
  const now = new Date();
  const sessions = await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  const tokens = await db.userToken.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] } });
  let logs = 0;
  for (const s of await db.schoolSettings.findMany()) {
    const cutoff = new Date(now.getTime() - s.dataRetentionDays * 864e5);
    logs += (await db.notificationLog.deleteMany({ where: { createdAt: { lt: cutoff }, notification: { schoolId: s.schoolId } } })).count;
  }
  logger.info("retention", { sessions: sessions.count, tokens: tokens.count, logs });
  return { sessions: sessions.count, tokens: tokens.count, logs };
}
