import { Prisma } from "@prisma/client";
import { db } from "../db";
import { getIntegration, type Integration } from "../integrations";
import { hmacHex, safeEqual } from "../crypto";
import { badRequest, configRequired, notFound, AppError } from "../errors";
import { capturePayment, balanceOf } from "../services/fees";
import { guardianStudentIds } from "../access";
import { hasPermission, type Ctx } from "../http";
import { audit } from "../audit";
import { logger } from "../logger";

const API = "https://api.razorpay.com/v1";

async function rzp<T>(integ: Integration, method: string, path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${integ.values.keyId}:${integ.values.keySecret}`).toString("base64");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!res.ok) throw new AppError(502, "GATEWAY_ERROR", `Payment gateway error: ${json.error?.description ?? res.status}`);
  return json;
}

async function requireRazorpay(schoolId: string) {
  const i = await getIntegration(schoolId, "razorpay");
  if (!i.configured) {
    throw configRequired("Online payment is not configured for this school yet. Please pay at the school office or contact the accounts team.");
  }
  return i;
}

export async function gatewayStatus(schoolId: string) {
  const i = await getIntegration(schoolId, "razorpay");
  return { configured: i.configured, mode: i.values.keyId?.startsWith("rzp_live_") ? "live" : i.configured ? "test" : "not_configured" };
}

/** Creates a Razorpay order for (part of) an invoice balance. Parents may only pay their own children's invoices. */
export async function createOrder(ctx: Ctx, invoiceId: string, requested?: number) {
  const inv = await db.studentInvoice.findFirst({
    where: { id: invoiceId, schoolId: ctx.schoolId },
    include: { feeStructure: true, student: true },
  });
  if (!inv) throw notFound("Invoice not found");
  if (!hasPermission(ctx, ["fees.read"])) {
    const mine = await guardianStudentIds(ctx);
    if (!mine.includes(inv.studentId)) throw notFound("Invoice not found");
  }
  if (inv.status === "PAID" || inv.status === "CANCELLED") throw badRequest("This invoice has nothing to pay");
  const bal = balanceOf(inv);
  const amount = requested ? new Prisma.Decimal(requested) : bal;
  if (amount.lt(1) || amount.gt(bal)) throw badRequest("Amount must be at least ₹1 and not more than the balance");
  if (!amount.eq(bal) && inv.feeStructure && !inv.feeStructure.allowPartial) throw badRequest("Partial payment is not allowed for this fee");

  const integ = await requireRazorpay(ctx.schoolId);
  const payment = await db.payment.create({
    data: { schoolId: ctx.schoolId, invoiceId: inv.id, amount, method: "RAZORPAY", status: "CREATED", initiatedById: ctx.user.id },
  });
  const order = await rzp<{ id: string; amount: number; currency: string }>(integ, "POST", "/orders", {
    amount: amount.mul(100).toNumber(),
    currency: "INR",
    receipt: payment.id,
    notes: { schoolId: ctx.schoolId, invoiceId: inv.id, paymentId: payment.id, invoiceNo: inv.invoiceNo },
  });
  await db.payment.update({ where: { id: payment.id }, data: { gatewayOrderId: order.id } });
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
  return {
    keyId: integ.values.keyId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    name: school.name,
    description: `${inv.title} — ${inv.student.firstName} ${inv.student.lastName}`,
    prefill: { name: ctx.user.name, email: ctx.user.email ?? undefined },
  };
}

export function verifyCheckoutSignature(keySecret: string, orderId: string, paymentId: string, signature: string) {
  return safeEqual(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

export function verifyWebhookSignature(webhookSecret: string, rawBody: string, signature: string | null) {
  return !!signature && safeEqual(hmacHex(webhookSecret, rawBody), signature);
}

/**
 * Checkout callback. The signature proves the gateway authorised this payment for our order; we then
 * confirm with the gateway that it is captured before marking the invoice paid.
 */
export async function verifyCheckout(ctx: Ctx, input: { orderId: string; paymentId: string; signature: string }) {
  const payment = await db.payment.findFirst({ where: { gatewayOrderId: input.orderId, schoolId: ctx.schoolId } });
  if (!payment) throw notFound("Payment not found");
  const integ = await requireRazorpay(ctx.schoolId);
  if (!verifyCheckoutSignature(integ.values.keySecret!, input.orderId, input.paymentId, input.signature)) {
    await audit(ctx, "payment.signature_invalid", "Payment", payment.id, { after: { orderId: input.orderId } });
    throw badRequest("Payment signature verification failed");
  }
  if (payment.status === "CAPTURED") return { status: "CAPTURED", paymentId: payment.id };

  let gp = await rzp<{ id: string; status: string; amount: number; method: string; order_id: string; error_description?: string }>(
    integ, "GET", `/payments/${input.paymentId}`,
  );
  if (gp.order_id !== input.orderId) throw badRequest("Payment does not belong to this order");
  if (gp.status === "authorized") {
    gp = await rzp(integ, "POST", `/payments/${input.paymentId}/capture`, { amount: gp.amount, currency: "INR" });
  }
  if (gp.status === "captured") {
    if (gp.amount !== payment.amount.mul(100).toNumber()) throw badRequest("Amount mismatch");
    await capturePayment(payment.id, { verifiedVia: "CHECKOUT_SIGNATURE", gatewayPaymentId: gp.id, gatewayMethod: gp.method });
    return { status: "CAPTURED", paymentId: payment.id };
  }
  if (gp.status === "failed") {
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", gatewayPaymentId: gp.id, failureReason: gp.error_description } });
    return { status: "FAILED", paymentId: payment.id };
  }
  return { status: "PENDING", paymentId: payment.id }; // webhook/reconciliation will finish it
}

interface RzpWebhook {
  event: string;
  payload: {
    payment?: { entity: { id: string; order_id: string; amount: number; method: string; status: string; error_description?: string; notes?: Record<string, string> } };
    order?: { entity: { id: string } };
    refund?: { entity: { id: string; payment_id: string; amount: number; status: string } };
  };
}

/**
 * Razorpay webhook. Signature is verified against the owning school's webhook secret BEFORE any state
 * change; events are stored by x-razorpay-event-id so redeliveries are processed once.
 */
export async function handleRazorpayWebhook(rawBody: string, signature: string | null, eventIdHeader: string | null) {
  let body: RzpWebhook;
  try {
    body = JSON.parse(rawBody);
  } catch {
    throw badRequest("Invalid JSON");
  }
  const orderId = body.payload.payment?.entity.order_id ?? body.payload.order?.entity.id;
  const refundPaymentId = body.payload.refund?.entity.payment_id;
  const payment = orderId
    ? await db.payment.findUnique({ where: { gatewayOrderId: orderId } })
    : refundPaymentId
      ? await db.payment.findUnique({ where: { gatewayPaymentId: refundPaymentId } })
      : null;

  const eventId = eventIdHeader ?? `${body.event}:${orderId ?? refundPaymentId ?? "na"}:${hmacHex("evt", rawBody).slice(0, 16)}`;
  const integ = payment ? await getIntegration(payment.schoolId, "razorpay") : null;
  const secret = integ?.values.webhookSecret;
  const ok = !!secret && verifyWebhookSignature(secret, rawBody, signature);

  const existing = await db.paymentWebhookEvent.findUnique({ where: { eventId } });
  if (existing?.processedAt) return { duplicate: true };
  const evt =
    existing ??
    (await db.paymentWebhookEvent.create({
      data: { provider: "razorpay", eventId, eventType: body.event, signatureOk: ok, payload: body as unknown as Prisma.InputJsonValue },
    }));
  if (!ok) {
    await db.paymentWebhookEvent.update({ where: { id: evt.id }, data: { error: payment ? "Invalid signature" : "Unknown order" } });
    throw new AppError(400, "INVALID_SIGNATURE", "Webhook signature verification failed");
  }

  try {
    const pe = body.payload.payment?.entity;
    if ((body.event === "payment.captured" || body.event === "order.paid") && pe && payment) {
      if (pe.amount !== payment.amount.mul(100).toNumber()) throw new Error(`Amount mismatch ${pe.amount}`);
      await capturePayment(payment.id, { verifiedVia: "WEBHOOK", gatewayPaymentId: pe.id, gatewayMethod: pe.method });
    } else if (body.event === "payment.failed" && pe && payment && payment.status === "CREATED") {
      await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", gatewayPaymentId: pe.id, failureReason: pe.error_description ?? "Payment failed" } });
    } else if (body.event.startsWith("refund.") && body.payload.refund) {
      const re = body.payload.refund.entity;
      await db.refund.updateMany({ where: { gatewayRefundId: re.id }, data: { status: re.status === "processed" ? "PROCESSED" : re.status === "failed" ? "FAILED" : "PENDING" } });
    }
    await db.paymentWebhookEvent.update({ where: { id: evt.id }, data: { processedAt: new Date(), error: null } });
  } catch (e) {
    await db.paymentWebhookEvent.update({ where: { id: evt.id }, data: { error: String(e) } });
    logger.error("webhook processing failed", { eventId, error: String(e) });
    throw e;
  }
  return { processed: true };
}

/** Refund (full or partial). Gateway payments are refunded through Razorpay; offline ones are recorded. */
export async function refundPayment(ctx: Ctx, paymentId: string, amount: number, reason: string) {
  const p = await db.payment.findFirst({ where: { id: paymentId, schoolId: ctx.schoolId } });
  if (!p) throw notFound();
  if (p.status !== "CAPTURED" && p.status !== "PARTIALLY_REFUNDED") throw badRequest("Only captured payments can be refunded");
  const amt = new Prisma.Decimal(amount);
  const refundable = p.amount.minus(p.refundedAmount);
  if (amt.lte(0) || amt.gt(refundable)) throw badRequest(`Refund must be between ₹1 and ₹${refundable}`);

  let gatewayRefundId: string | undefined;
  let status = "PROCESSED";
  if (p.method === "RAZORPAY") {
    const integ = await requireRazorpay(ctx.schoolId);
    const r = await rzp<{ id: string; status: string }>(integ, "POST", `/payments/${p.gatewayPaymentId}/refund`, {
      amount: amt.mul(100).toNumber(),
      notes: { reason },
    });
    gatewayRefundId = r.id;
    status = r.status === "processed" ? "PROCESSED" : "PENDING";
  }
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "StudentInvoice" WHERE id = ${p.invoiceId} FOR UPDATE`;
    const refund = await tx.refund.create({
      data: { schoolId: ctx.schoolId, paymentId, amount: amt, reason, status, gatewayRefundId, createdById: ctx.user.id },
    });
    const totalRefunded = p.refundedAmount.plus(amt);
    await tx.payment.update({
      where: { id: p.id },
      data: { refundedAmount: totalRefunded, status: totalRefunded.gte(p.amount) ? "REFUNDED" : "PARTIALLY_REFUNDED" },
    });
    const inv = await tx.studentInvoice.findUniqueOrThrow({ where: { id: p.invoiceId } });
    const paid = inv.amountPaid.minus(amt);
    await tx.studentInvoice.update({
      where: { id: inv.id },
      data: { amountPaid: paid, status: paid.gte(inv.total) ? "PAID" : paid.gt(0) ? "PARTIAL" : "UNPAID" },
    });
    await audit(ctx, "payment.refund", "Payment", p.id, { after: { amount, reason, gatewayRefundId } }, tx);
    return refund;
  });
}

/** Reconciles orders that never got a webhook (e.g. webhook delivery outage). */
export async function reconcilePendingPayments(schoolId: string) {
  const integ = await getIntegration(schoolId, "razorpay");
  if (!integ.configured) return { checked: 0 };
  const pending = await db.payment.findMany({
    where: { schoolId, method: "RAZORPAY", status: "CREATED", gatewayOrderId: { not: null }, createdAt: { lt: new Date(Date.now() - 10 * 60e3) } },
    take: 50,
  });
  let captured = 0;
  for (const p of pending) {
    try {
      const r = await rzp<{ items: { id: string; status: string; amount: number; method: string }[] }>(integ, "GET", `/orders/${p.gatewayOrderId}/payments`);
      const cap = r.items.find((i) => i.status === "captured");
      if (cap && cap.amount === p.amount.mul(100).toNumber()) {
        await capturePayment(p.id, { verifiedVia: "RECONCILIATION", gatewayPaymentId: cap.id, gatewayMethod: cap.method });
        captured++;
      } else if (Date.now() - p.createdAt.getTime() > 24 * 3600e3) {
        await db.payment.update({ where: { id: p.id }, data: { status: "FAILED", failureReason: "Abandoned / not completed within 24h" } });
      }
    } catch (e) {
      logger.warn("reconcile failed", { paymentId: p.id, error: String(e) });
    }
  }
  return { checked: pending.length, captured };
}
