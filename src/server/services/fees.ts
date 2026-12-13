import { Prisma, PaymentMethod } from "@prisma/client";
import { DateTime } from "luxon";
import { db, type Tx } from "../db";
import { nextCounter, pad } from "../counters";
import { badRequest, notFound } from "../errors";
import { env } from "../env";
import { notify } from "../notifications/engine";
import { guardianRecipients } from "../access";
import { audit } from "../audit";
import { money, atLocalTime } from "../school";
import type { Ctx } from "../http";
import { logger } from "../logger";

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
export const balanceOf = (inv: { total: Prisma.Decimal; amountPaid: Prisma.Decimal }) => inv.total.minus(inv.amountPaid);
const fmtDate = (d: Date) => DateTime.fromJSDate(d, { zone: "utc" }).toFormat("dd LLL yyyy");

// ── Configuration ──

export async function upsertStructure(
  ctx: Ctx,
  input: { id?: string; academicYearId: string; classId: string; name: string; dueDate: Date; lateFeeAmount: number; allowPartial: boolean; items: { categoryId: string; amount: number }[] },
) {
  const cls = await db.class.findFirst({ where: { id: input.classId, schoolId: ctx.schoolId, academicYearId: input.academicYearId } });
  if (!cls) throw badRequest("Class does not belong to that academic year");
  const cats = await db.feeCategory.count({ where: { schoolId: ctx.schoolId, id: { in: input.items.map((i) => i.categoryId) } } });
  if (cats !== new Set(input.items.map((i) => i.categoryId)).size) throw badRequest("Invalid fee category");
  const data = {
    academicYearId: input.academicYearId, classId: input.classId, name: input.name, dueDate: input.dueDate,
    lateFeeAmount: input.lateFeeAmount, allowPartial: input.allowPartial,
  };
  return db.$transaction(async (tx) => {
    let s;
    if (input.id) {
      const existing = await tx.feeStructure.findFirst({ where: { id: input.id, schoolId: ctx.schoolId } });
      if (!existing) throw notFound();
      if (await tx.studentInvoice.count({ where: { feeStructureId: input.id } })) {
        throw badRequest("Invoices were already generated from this structure; create a new structure instead");
      }
      s = await tx.feeStructure.update({ where: { id: input.id }, data });
      await tx.feeStructureItem.deleteMany({ where: { feeStructureId: s.id } });
    } else {
      s = await tx.feeStructure.create({ data: { ...data, schoolId: ctx.schoolId } });
    }
    await tx.feeStructureItem.createMany({ data: input.items.map((i) => ({ feeStructureId: s.id, categoryId: i.categoryId, amount: i.amount })) });
    await audit(ctx, input.id ? "fee.structure.update" : "fee.structure.create", "FeeStructure", s.id, { after: input }, tx);
    return s;
  });
}

// ── Invoices ──

/**
 * Generates one invoice per enrolled student of the structure's class (idempotent: the unique
 * (studentId, feeStructureId) constraint skips students already invoiced), applying discounts.
 */
export async function generateInvoices(ctx: Ctx, feeStructureId: string, opts: { notifyParents: boolean }) {
  const fs = await db.feeStructure.findFirst({
    where: { id: feeStructureId, schoolId: ctx.schoolId, deletedAt: null },
    include: { items: { include: { category: true } }, class: { include: { sections: true } } },
  });
  if (!fs) throw notFound("Fee structure not found");
  const enrollments = await db.studentEnrollment.findMany({
    where: { academicYearId: fs.academicYearId, sectionId: { in: fs.class.sections.map((s) => s.id) }, student: { status: "ACTIVE", deletedAt: null } },
    select: { studentId: true },
  });
  const already = new Set(
    (await db.studentInvoice.findMany({ where: { feeStructureId }, select: { studentId: true } })).map((i) => i.studentId),
  );
  const year = await db.academicYear.findUniqueOrThrow({ where: { id: fs.academicYearId } });
  const created: string[] = [];

  for (const { studentId } of enrollments) {
    if (already.has(studentId)) continue;
    const discounts = await db.studentDiscount.findMany({ where: { studentId, academicYearId: fs.academicYearId } });
    const items = fs.items.map((it) => {
      let disc = D(0);
      for (const d of discounts.filter((d) => !d.categoryId || d.categoryId === it.categoryId)) {
        if (d.percent) disc = disc.plus(it.amount.mul(d.percent).div(100));
        if (d.amount && d.categoryId) disc = disc.plus(d.amount); // flat amounts only for category-specific discounts
      }
      if (disc.gt(it.amount)) disc = it.amount;
      return { categoryId: it.categoryId, description: it.category.name, amount: it.amount, discount: disc.toDecimalPlaces(2) };
    });
    const subtotal = items.reduce((s, i) => s.plus(i.amount), D(0));
    const discountTotal = items.reduce((s, i) => s.plus(i.discount), D(0));
    try {
      const inv = await db.$transaction(async (tx) => {
        const seq = await nextCounter(tx, ctx.schoolId, `INV-${year.startDate.getUTCFullYear()}`);
        return tx.studentInvoice.create({
          data: {
            schoolId: ctx.schoolId, invoiceNo: `INV-${year.startDate.getUTCFullYear()}-${pad(seq)}`, studentId,
            academicYearId: fs.academicYearId, feeStructureId, title: fs.name, dueDate: fs.dueDate, subtotal, discountTotal,
            total: subtotal.minus(discountTotal), status: subtotal.minus(discountTotal).lte(0) ? "PAID" : "UNPAID",
            createdById: ctx.user.id, items: { create: items },
          },
        });
      });
      created.push(inv.id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  await audit(ctx, "fee.invoices.generate", "FeeStructure", feeStructureId, { after: { created: created.length } });
  if (opts.notifyParents) for (const id of created) await notifyInvoice(ctx.schoolId, id);
  return { created: created.length, skipped: enrollments.length - created.length };
}

async function invoiceWithStudent(id: string) {
  return db.studentInvoice.findUniqueOrThrow({ where: { id }, include: { student: true } });
}

export async function notifyInvoice(schoolId: string, invoiceId: string) {
  const inv = await invoiceWithStudent(invoiceId);
  if (balanceOf(inv).lte(0)) return;
  const gs = await guardianRecipients([inv.studentId]);
  await notify({
    schoolId,
    eventType: "FEE_INVOICE",
    recipients: gs.map((g) => g.recipient),
    variables: {
      parentName: gs[0]?.recipient.name ?? "Parent", invoiceNo: inv.invoiceNo, amount: money(balanceOf(inv)),
      studentName: `${inv.student.firstName} ${inv.student.lastName}`, title: inv.title, dueDate: fmtDate(inv.dueDate),
      payUrl: `${env().APP_URL}/portal/fees?invoice=${inv.id}`,
    },
    relatedType: "StudentInvoice",
    relatedId: inv.id,
    dedupeKey: `fee-invoice:${inv.id}`,
  });
}

export async function listInvoices(
  ctx: Ctx,
  f: { status?: string; classId?: string; sectionId?: string; studentId?: string; q?: string; overdue?: boolean; academicYearId?: string; skip?: number; take?: number },
  restrictStudentIds?: string[],
) {
  let studentIds: string[] | undefined = restrictStudentIds;
  if (f.classId || f.sectionId) {
    const enr = await db.studentEnrollment.findMany({
      where: { schoolId: ctx.schoolId, sectionId: f.sectionId, section: f.classId ? { classId: f.classId } : undefined },
      select: { studentId: true },
    });
    const ids = enr.map((e) => e.studentId);
    studentIds = studentIds ? studentIds.filter((s) => ids.includes(s)) : ids;
  }
  const where: Prisma.StudentInvoiceWhereInput = {
    schoolId: ctx.schoolId,
    academicYearId: f.academicYearId,
    status: f.status ? (f.status as Prisma.EnumInvoiceStatusFilter["equals"]) : undefined,
    studentId: f.studentId ?? (studentIds ? { in: studentIds } : undefined),
    dueDate: f.overdue ? { lt: new Date() } : undefined,
    ...(f.overdue ? { status: { in: ["UNPAID", "PARTIAL"] } } : {}),
    OR: f.q
      ? [
          { invoiceNo: { contains: f.q, mode: "insensitive" } },
          { student: { firstName: { contains: f.q, mode: "insensitive" } } },
          { student: { lastName: { contains: f.q, mode: "insensitive" } } },
          { student: { admissionNo: { contains: f.q, mode: "insensitive" } } },
        ]
      : undefined,
  };
  const [items, total, agg] = await Promise.all([
    db.studentInvoice.findMany({
      where, orderBy: [{ dueDate: "desc" }, { invoiceNo: "desc" }], skip: f.skip, take: f.take,
      include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } },
    }),
    db.studentInvoice.count({ where }),
    db.studentInvoice.aggregate({ where: { ...where, status: { not: "CANCELLED" } }, _sum: { total: true, amountPaid: true } }),
  ]);
  return {
    items: items.map((i) => ({ ...i, balance: balanceOf(i) })),
    total,
    totals: { billed: agg._sum.total ?? 0, collected: agg._sum.amountPaid ?? 0, outstanding: D(agg._sum.total ?? 0).minus(agg._sum.amountPaid ?? 0) },
  };
}

export async function getInvoice(ctx: Ctx, id: string) {
  const inv = await db.studentInvoice.findFirst({
    where: { id, schoolId: ctx.schoolId },
    include: {
      items: true,
      student: true,
      payments: { orderBy: { createdAt: "desc" }, include: { receipt: true, refunds: true } },
    },
  });
  if (!inv) throw notFound("Invoice not found");
  return { ...inv, balance: balanceOf(inv) };
}

export async function cancelInvoice(ctx: Ctx, id: string, reason: string) {
  const inv = await db.studentInvoice.findFirst({ where: { id, schoolId: ctx.schoolId } });
  if (!inv) throw notFound();
  if (inv.amountPaid.gt(0)) throw badRequest("Invoice has payments; refund them before cancelling");
  await audit(ctx, "fee.invoice.cancel", "StudentInvoice", id, { before: { status: inv.status }, after: { status: "CANCELLED", reason } });
  return db.studentInvoice.update({ where: { id }, data: { status: "CANCELLED" } });
}

// ── Applying money ──

/**
 * Applies a verified payment to its invoice and issues a receipt, atomically.
 * The invoice row is locked (FOR UPDATE) so concurrent webhook + checkout callbacks cannot double-apply.
 * Returns null if the payment was already captured (idempotent).
 */
export async function capturePayment(
  paymentId: string,
  info: { verifiedVia: string; gatewayPaymentId?: string; gatewayMethod?: string; paidAt?: Date },
) {
  const result = await db.$transaction(async (tx) => {
    const p0 = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    await tx.$queryRaw`SELECT id FROM "StudentInvoice" WHERE id = ${p0.invoiceId} FOR UPDATE`;
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (p.status === "CAPTURED") return null;
    const inv = await tx.studentInvoice.findUniqueOrThrow({ where: { id: p.invoiceId } });
    const newPaid = inv.amountPaid.plus(p.amount);
    // Over-payment can only happen if two different orders were paid for the same balance; it is still
    // recorded (money was received) and flagged for refund/reconciliation via the negative balance.
    if (newPaid.gt(inv.total)) logger.warn("invoice overpaid", { invoiceId: inv.id, paymentId });
    await tx.payment.update({
      where: { id: p.id },
      data: {
        status: "CAPTURED", verifiedVia: info.verifiedVia, gatewayPaymentId: info.gatewayPaymentId ?? p.gatewayPaymentId,
        gatewayMethod: info.gatewayMethod ?? p.gatewayMethod, paidAt: info.paidAt ?? new Date(), failureReason: null,
      },
    });
    await tx.studentInvoice.update({
      where: { id: inv.id },
      data: { amountPaid: newPaid, status: newPaid.gte(inv.total) ? "PAID" : "PARTIAL" },
    });
    const receipt = await issueReceipt(tx, p.schoolId, p.id, inv.total.minus(newPaid));
    return { invoiceId: inv.id, receipt };
  });
  if (result) await notifyPayment(paymentId).catch((e) => logger.error("payment notify failed", { error: String(e) }));
  return result;
}

async function issueReceipt(tx: Tx, schoolId: string, paymentId: string, balanceAfter: Prisma.Decimal) {
  const yr = new Date().getUTCFullYear();
  const seq = await nextCounter(tx, schoolId, `RCT-${yr}`);
  return tx.feeReceipt.create({
    data: { schoolId, paymentId, receiptNo: `RCT-${yr}-${pad(seq)}`, balanceAfter: balanceAfter.lt(0) ? 0 : balanceAfter },
  });
}

async function notifyPayment(paymentId: string) {
  const p = await db.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { receipt: true, invoice: { include: { student: true } } } });
  const gs = await guardianRecipients([p.invoice.studentId]);
  await notify({
    schoolId: p.schoolId,
    eventType: "PAYMENT_SUCCESS",
    recipients: gs.map((g) => g.recipient),
    variables: {
      parentName: gs[0]?.recipient.name ?? "Parent", amount: money(p.amount), studentName: `${p.invoice.student.firstName} ${p.invoice.student.lastName}`,
      invoiceNo: p.invoice.invoiceNo, receiptNo: p.receipt?.receiptNo ?? "", balance: money(p.receipt?.balanceAfter ?? 0),
      receiptUrl: `${env().APP_URL}/portal/fees?receipt=${p.id}`,
    },
    relatedType: "Payment",
    relatedId: p.id,
    dedupeKey: `payment-success:${p.id}`,
  });
}

export async function recordOfflinePayment(
  ctx: Ctx,
  input: { invoiceId: string; amount: number; method: Exclude<PaymentMethod, "RAZORPAY">; referenceNo?: string; paidAt?: Date },
) {
  const inv = await db.studentInvoice.findFirst({ where: { id: input.invoiceId, schoolId: ctx.schoolId }, include: { feeStructure: true } });
  if (!inv) throw notFound("Invoice not found");
  if (inv.status === "CANCELLED" || inv.status === "PAID") throw badRequest("Invoice is not payable");
  const amount = D(input.amount);
  const bal = balanceOf(inv);
  if (amount.lte(0) || amount.gt(bal)) throw badRequest(`Amount must be between ₹1 and the balance ${money(bal)}`);
  if (inv.feeStructure && !inv.feeStructure.allowPartial && !amount.eq(bal)) throw badRequest("Partial payments are not allowed for this fee");
  if (["CHEQUE", "BANK_TRANSFER", "UPI_OFFLINE"].includes(input.method) && !input.referenceNo) throw badRequest("Reference number is required");

  const p = await db.payment.create({
    data: {
      schoolId: ctx.schoolId, invoiceId: inv.id, amount, method: input.method, referenceNo: input.referenceNo,
      recordedById: ctx.user.id, status: "CREATED",
    },
  });
  const r = await capturePayment(p.id, { verifiedVia: "OFFLINE_ENTRY", paidAt: input.paidAt });
  await audit(ctx, "payment.offline", "Payment", p.id, { after: { ...input, receiptNo: r?.receipt.receiptNo } });
  return { paymentId: p.id, receiptNo: r?.receipt.receiptNo };
}

// ── Scheduled jobs ──

/** Adds the configured flat late fee once to each overdue invoice with a balance. */
export async function applyLateFees(schoolId: string, today: Date) {
  const settings = await db.schoolSettings.findUnique({ where: { schoolId } });
  const cutoff = new Date(today.getTime() - (settings?.lateFeeGraceDays ?? 0) * 864e5);
  const overdue = await db.studentInvoice.findMany({
    where: { schoolId, status: { in: ["UNPAID", "PARTIAL"] }, dueDate: { lt: cutoff }, lateFeeAppliedAt: null, feeStructure: { lateFeeAmount: { gt: 0 } } },
    include: { feeStructure: true },
  });
  const lateCat = await db.feeCategory.findFirst({ where: { schoolId, type: "LATE_FEE" } });
  let n = 0;
  for (const inv of overdue) {
    const fee = inv.feeStructure!.lateFeeAmount;
    const r = await db.studentInvoice.updateMany({
      where: { id: inv.id, lateFeeAppliedAt: null },
      data: { lateFeeAppliedAt: new Date(), lateFee: fee, total: { increment: fee } },
    });
    if (r.count) {
      await db.invoiceItem.create({ data: { invoiceId: inv.id, categoryId: lateCat?.id, description: "Late payment penalty", amount: fee } });
      n++;
    }
  }
  return n;
}

/**
 * Queues reminders for invoices whose due date is offset days from today (default -7, -3, 0, +3)
 * plus custom dates. Only invoices with an outstanding balance are considered, and the engine
 * re-checks the balance right before sending, so fully paid invoices are never reminded.
 */
export async function scheduleFeeReminders(schoolId: string, today: Date) {
  const school = await db.school.findUniqueOrThrow({ where: { id: schoolId }, include: { settings: true } });
  const s = school.settings;
  const offsets = s?.feeReminderOffsets ?? [-7, -3, 0, 3];
  const sendAt = atLocalTime(today, s?.feeReminderTime ?? "09:00", school.timezone);
  const at = sendAt < new Date() ? new Date() : sendAt;
  const todayIso = today.toISOString().slice(0, 10);
  const isCustom = (s?.feeReminderCustomDates ?? []).some((d) => d.toISOString().slice(0, 10) === todayIso);

  const groups: { key: string; when: (d: Date) => string; where: Prisma.StudentInvoiceWhereInput }[] = offsets.map((off) => ({
    key: String(off),
    when: (d: Date) => (off < 0 ? `due on ${fmtDate(d)}` : off === 0 ? "due today" : `overdue since ${fmtDate(d)}`),
    where: { dueDate: new Date(today.getTime() - off * 864e5) },
  }));
  if (isCustom) groups.push({ key: `custom-${todayIso}`, when: (d) => `due on ${fmtDate(d)}`, where: {} });

  let queued = 0;
  for (const g of groups) {
    const invoices = await db.studentInvoice.findMany({
      where: { schoolId, status: { in: ["UNPAID", "PARTIAL"] }, ...g.where },
      include: { student: true },
    });
    for (const inv of invoices) {
      const bal = balanceOf(inv);
      if (bal.lte(0)) continue;
      const gs = await guardianRecipients([inv.studentId]);
      const ids = await notify({
        schoolId,
        eventType: "FEE_REMINDER",
        recipients: gs.map((x) => x.recipient),
        variables: {
          parentName: gs[0]?.recipient.name ?? "Parent", balance: money(bal), studentName: `${inv.student.firstName} ${inv.student.lastName}`,
          invoiceNo: inv.invoiceNo, when: g.when(inv.dueDate), payUrl: `${env().APP_URL}/portal/fees?invoice=${inv.id}`,
        },
        relatedType: "StudentInvoice",
        relatedId: inv.id,
        dedupeKey: `fee-reminder:${inv.id}:${g.key}`,
        scheduledAt: at,
      });
      queued += ids.length;
    }
  }
  return queued;
}
