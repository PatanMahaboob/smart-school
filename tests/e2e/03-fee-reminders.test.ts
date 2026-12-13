import { describe, expect, it, beforeAll } from "vitest";
import { DateTime } from "luxon";
import { scheduleFeeReminders } from "@/server/services/fees";
import { processNotification } from "@/server/notifications/engine";
import { db, login, parentChildren, school } from "./helpers";

/**
 * Mandatory #3: automated fee reminders go only to parents with an outstanding balance.
 * The scheduler is run in-process for a chosen "today" exactly as the hourly worker job does.
 */
describe("fee reminders", () => {
  let schoolId: string;
  let today: Date;
  let unpaidId: string;
  let paidId: string;

  beforeAll(async () => {
    const s = await school();
    schoolId = s.id;
    // A day far from any seeded due date; reminder offset -7 ⇒ invoices due 7 days later.
    const t = DateTime.now().setZone(s.timezone).plus({ days: 40 }).toISODate()!;
    today = new Date(`${t}T00:00:00.000Z`);
    const due = new Date(today.getTime() + 7 * 864e5);

    const exclude = (await parentChildren("parent")).map((k) => k.id); // leave the payment test's invoices alone
    const pick = await db.studentInvoice.findMany({
      where: { schoolId, status: "UNPAID", amountPaid: 0, studentId: { notIn: exclude } },
      distinct: ["studentId"],
      take: 2,
    });
    expect(pick).toHaveLength(2);
    [unpaidId, paidId] = pick.map((i) => i.id);
    await db.studentInvoice.updateMany({ where: { id: { in: [unpaidId, paidId] } }, data: { dueDate: due } });

    // One of the two is paid in full at the accounts counter.
    const accounts = await login("accounts");
    const inv = pick[1];
    const r = await accounts.post("/api/fees/offline", { invoiceId: inv.id, amount: Number(inv.total), method: "CASH" });
    expect(r.receiptNo).toMatch(/^RCT-/);
  });

  it("queues a reminder for the unpaid invoice and none for the paid one", async () => {
    const queued = await scheduleFeeReminders(schoolId, today);
    expect(queued).toBeGreaterThan(0);
    const forUnpaid = await db.notification.findMany({ where: { eventType: "FEE_REMINDER", relatedId: unpaidId } });
    const forPaid = await db.notification.count({ where: { eventType: "FEE_REMINDER", relatedId: paidId } });
    expect(forUnpaid.length).toBeGreaterThan(0);
    expect(forPaid).toBe(0);
    expect(forUnpaid[0].dedupeKey).toContain(`fee-reminder:${unpaidId}:-7`);
    // Every invoice the scheduler touched today really has a balance.
    const touched = await db.notification.findMany({ where: { eventType: "FEE_REMINDER", dedupeKey: { contains: ":-7:" } }, select: { relatedId: true } });
    const invs = await db.studentInvoice.findMany({ where: { id: { in: touched.map((t) => t.relatedId!) } } });
    for (const i of invs) expect(i.total.gt(i.amountPaid)).toBe(true);
  });

  it("is idempotent when the hourly job runs again the same day", async () => {
    const before = await db.notification.count({ where: { eventType: "FEE_REMINDER", relatedId: unpaidId } });
    await scheduleFeeReminders(schoolId, today);
    expect(await db.notification.count({ where: { eventType: "FEE_REMINDER", relatedId: unpaidId } })).toBe(before);
  });

  it("drops an already-queued reminder if the parent pays before it is sent", async () => {
    const accounts = await login("accounts");
    const inv = await db.studentInvoice.findUniqueOrThrow({ where: { id: unpaidId } });
    await accounts.post("/api/fees/offline", { invoiceId: unpaidId, amount: Number(inv.total), method: "CASH" });
    const pending = await db.notification.findMany({ where: { eventType: "FEE_REMINDER", relatedId: unpaidId, status: "PENDING" } });
    expect(pending.length).toBeGreaterThan(0);
    await db.notification.updateMany({ where: { id: { in: pending.map((p) => p.id) } }, data: { scheduledAt: new Date() } }); // make it due now
    for (const p of pending) expect(await processNotification(p.id)).toBe("CANCELLED");
    const after = await db.notification.findMany({ where: { id: { in: pending.map((p) => p.id) } } });
    for (const n of after) {
      expect(n.status).toBe("CANCELLED");
      expect(n.sentAt).toBeNull();
      expect(n.lastError).toMatch(/fully paid/);
    }
  });
});
