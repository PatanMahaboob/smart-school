import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it, beforeAll } from "vitest";
import { Client, db, login, parentChildren } from "./helpers";

const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET!;
const sign = (raw: string, secret = WEBHOOK_SECRET) => createHmac("sha256", secret).update(raw).digest("hex");

/**
 * Mandatory #2: a successful online payment updates the invoice and produces a valid receipt.
 * The order row is created the way createOrder() leaves it (status CREATED + gateway order id) because
 * the suite never calls Razorpay's servers; everything after that goes through the real webhook endpoint
 * with an HMAC signature made with the TEST webhook secret from .env.test.
 */
describe("Razorpay payment → invoice + receipt", () => {
  let parent: Client;
  let invoiceId: string;
  let paymentId: string;
  let orderId: string;
  let amountPaise: number;

  beforeAll(async () => {
    parent = await login("parent");
    const kids = await parentChildren("parent");
    const inv = await db.studentInvoice.findFirstOrThrow({
      where: { studentId: { in: kids.map((k) => k.id) }, status: "UNPAID", amountPaid: 0 },
      orderBy: { dueDate: "asc" },
    });
    invoiceId = inv.id;
    orderId = "order_E2E" + randomUUID().replace(/-/g, "").slice(0, 12);
    const p = await db.payment.create({
      data: { schoolId: inv.schoolId, invoiceId: inv.id, amount: inv.total, method: "RAZORPAY", status: "CREATED", gatewayOrderId: orderId },
    });
    paymentId = p.id;
    amountPaise = Math.round(Number(inv.total) * 100);
  });

  const event = (type: string) =>
    JSON.stringify({
      entity: "event", event: type,
      payload: { payment: { entity: { id: "pay_E2E" + paymentId.slice(-10), order_id: orderId, amount: amountPaise, currency: "INR", method: "upi", status: "captured" } } },
    });

  it("refuses a webhook with an invalid signature and changes nothing", async () => {
    const raw = event("payment.captured");
    const bad = await fetch(process.env.APP_URL + "/api/webhooks/razorpay", {
      method: "POST", body: raw,
      headers: { "content-type": "application/json", "x-razorpay-signature": sign(raw, "not-the-secret"), "x-razorpay-event-id": "evt_bad_" + paymentId },
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("INVALID_SIGNATURE");
    const inv = await db.studentInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(inv.status).toBe("UNPAID");
    expect((await db.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe("CREATED");
  });

  it("refuses a forged checkout callback (bad signature)", async () => {
    const res = await parent.req("POST", "/api/payments/verify", { orderId, paymentId: "pay_forged", signature: "0".repeat(64) });
    expect(res.status).toBe(400);
    expect((await db.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe("CREATED");
  });

  it("captures on a correctly signed webhook: invoice PAID, receipt issued, parent notified", async () => {
    const raw = event("payment.captured");
    const eventId = "evt_ok_" + paymentId;
    const post = () =>
      fetch(process.env.APP_URL + "/api/webhooks/razorpay", {
        method: "POST", body: raw, headers: { "content-type": "application/json", "x-razorpay-signature": sign(raw), "x-razorpay-event-id": eventId },
      });
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ processed: true });

    const inv = await db.studentInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(inv.status).toBe("PAID");
    expect(inv.amountPaid.toString()).toBe(inv.total.toString());
    const p = await db.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { receipt: true } });
    expect(p.status).toBe("CAPTURED");
    expect(p.verifiedVia).toBe("WEBHOOK");
    expect(p.receipt?.receiptNo).toMatch(/^RCT-\d{4}-\d{6}$/);
    expect(Number(p.receipt?.balanceAfter)).toBe(0);
    expect(await db.notification.count({ where: { relatedType: "Payment", relatedId: paymentId, eventType: "PAYMENT_SUCCESS" } })).toBeGreaterThan(0);

    // Redelivery of the same event is a no-op (no double credit, no second receipt).
    const again = await post();
    expect(await again.json()).toEqual({ duplicate: true });
    const inv2 = await db.studentInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(inv2.amountPaid.toString()).toBe(inv.amountPaid.toString());
    expect(await db.feeReceipt.count({ where: { paymentId } })).toBe(1);
  });

  it("lets the parent download the receipt PDF", async () => {
    const res = await parent.req("GET", `/api/payments/${paymentId}/receipt`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(1000);
  });

  it("does not let a different parent download that receipt", async () => {
    const other = await login("parent2");
    expect((await other.req("GET", `/api/payments/${paymentId}/receipt`)).status).toBe(404);
  });

  it("reports the gateway as test mode (sandbox keys), never live", async () => {
    const accounts = await login("accounts");
    const gw = await accounts.get("/api/fees/gateway");
    expect(gw).toMatchObject({ configured: true, mode: "test" });
  });
});
