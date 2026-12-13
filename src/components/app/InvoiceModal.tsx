"use client";
import { useState } from "react";
import { Bell, Download, Undo2, Wallet, XCircle } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { fmtDate, fmtDateTime, inr, todayIso, titleCase } from "@/lib/format";
import { Alert, Button, Field, Input, Loading, Modal, Select, StatusBadge, Table, useAction } from "@/components/ui";
import { useCan } from "@/components/app/AppShell";

export type Payment = { id: string; amount: string; method: string; status: string; gatewayPaymentId: string | null; gatewayOrderId: string | null; referenceNo: string | null; verifiedVia: string | null; paidAt: string | null; createdAt: string; refundedAmount: string; failureReason: string | null; receipt: { receiptNo: string } | null; refunds: { id: string; amount: string; status: string; reason: string; createdAt: string }[] };
type Inv = { id: string; invoiceNo: string; title: string; dueDate: string; status: string; subtotal: string; discountTotal: string; lateFee: string; total: string; amountPaid: string; balance: string; student: { firstName: string; lastName: string; admissionNo: string }; items: { id: string; description: string; amount: string; discount: string }[]; payments: Payment[] };

export function RefundModal({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => void }) {
  const refundable = Number(payment.amount) - Number(payment.refundedAmount);
  const [f, setF] = useState({ amount: String(refundable), reason: "" });
  const run = useAction(() => post(`/api/payments/${payment.id}/refund`, { amount: Number(f.amount), reason: f.reason }), { success: "Refund recorded", onDone });
  return (
    <Modal open onClose={onClose} title="Refund payment" size="sm" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={run.loading} disabled={!f.reason || Number(f.amount) <= 0 || Number(f.amount) > refundable} onClick={() => run.run()}>Refund {inr(f.amount)}</Button></>}>
      {payment.method === "RAZORPAY" ? <Alert tone="info" className="mb-4">The refund is issued through Razorpay to the original payment method. Its status updates when Razorpay confirms.</Alert> : <Alert tone="warning" className="mb-4">Offline payment: record this only after handing the money back. The invoice balance is increased accordingly.</Alert>}
      <div className="space-y-4">
        <Field label={`Amount (max ${inr(refundable)})`}><Input type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Reason" required><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function InvoiceModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const can = useCan();
  const { data: inv, mutate } = useApi<Inv>(`/api/fees/invoices/${id}`);
  const [mode, setMode] = useState<"view" | "pay" | "cancel">("view");
  const [pay, setPay] = useState({ amount: "", method: "CASH", referenceNo: "", paidAt: todayIso() });
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState<Payment | null>(null);
  const done = () => { mutate(); onChanged(); setMode("view"); };
  const offline = useAction(() => post<{ receiptNo: string; paymentId: string }>("/api/fees/offline", { invoiceId: id, amount: Number(pay.amount), method: pay.method, referenceNo: pay.referenceNo || undefined, paidAt: pay.paidAt }), { success: (r) => `Payment recorded — receipt ${r.receiptNo}`, onDone: done });
  const remind = useAction(() => post<{ queued: number }>(`/api/fees/invoices/${id}/remind`), { success: (r) => `Reminder queued to ${r.queued} channel(s) — see Notifications for delivery status` });
  const cancel = useAction(() => post(`/api/fees/invoices/${id}/cancel`, { reason }), { success: "Invoice cancelled", onDone: done });
  const open = inv && ["UNPAID", "PARTIAL"].includes(inv.status);
  return (
    <Modal open size="lg" onClose={onClose} title={inv ? `${inv.invoiceNo} · ${inv.student.firstName} ${inv.student.lastName}` : "Invoice"}
      footer={inv && mode === "view" ? <>
        {open && can("fees.manage") && <Button variant="ghost" onClick={() => setMode("cancel")} disabled={Number(inv.amountPaid) > 0}><XCircle className="size-4" /> Cancel invoice</Button>}
        {open && can("fees.manage") && <Button variant="outline" loading={remind.loading} onClick={() => remind.run()}><Bell className="size-4" /> Send reminder</Button>}
        {open && can("payments.record") && <Button onClick={() => { setPay({ ...pay, amount: String(Number(inv.balance)) }); setMode("pay"); }}><Wallet className="size-4" /> Record payment</Button>}
      </> : inv && mode === "pay" ? <>
        <Button variant="ghost" onClick={() => setMode("view")}>Back</Button>
        <Button loading={offline.loading} disabled={!Number(pay.amount)} onClick={() => offline.run()}>Record {inr(pay.amount)}</Button>
      </> : <>
        <Button variant="ghost" onClick={() => setMode("view")}>Back</Button>
        <Button variant="danger" loading={cancel.loading} disabled={reason.length < 3} onClick={() => cancel.run()}>Cancel invoice</Button>
      </>}>
      {!inv ? <Loading /> : mode === "pay" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Alert tone="info" className="sm:col-span-2">Balance due {inr(inv.balance)}. A receipt is generated immediately and the parent is notified.</Alert>
          <Field label="Amount" required><Input type="number" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
          <Field label="Method"><Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}><option value="CASH">Cash</option><option value="CHEQUE">Cheque</option><option value="BANK_TRANSFER">Bank transfer</option><option value="UPI_OFFLINE">UPI (at counter)</option></Select></Field>
          <Field label="Reference no" hint={pay.method === "CASH" ? "Optional" : "Required: cheque / UTR number"}><Input value={pay.referenceNo} onChange={(e) => setPay({ ...pay, referenceNo: e.target.value })} /></Field>
          <Field label="Paid on"><Input type="date" value={pay.paidAt} max={todayIso()} onChange={(e) => setPay({ ...pay, paidAt: e.target.value })} /></Field>
        </div>
      ) : mode === "cancel" ? (
        <Field label="Reason for cancelling" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm"><StatusBadge status={inv.status} /><span>{inv.title}</span><span className="text-slate-500">Due {fmtDate(inv.dueDate)}</span></div>
          <Table>
            <thead><tr><th>Item</th><th className="text-right">Amount</th><th className="text-right">Discount</th></tr></thead>
            <tbody>
              {inv.items.map((i) => <tr key={i.id}><td>{i.description}</td><td className="text-right tabular-nums">{inr(i.amount)}</td><td className="text-right tabular-nums">{Number(i.discount) ? `− ${inr(i.discount)}` : "—"}</td></tr>)}
              {Number(inv.lateFee) > 0 && <tr><td>Late fee</td><td className="text-right tabular-nums">{inr(inv.lateFee)}</td><td /></tr>}
            </tbody>
          </Table>
          <dl className="mt-3 ml-auto max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt>Total</dt><dd className="font-medium tabular-nums">{inr(inv.total)}</dd></div>
            <div className="flex justify-between"><dt>Paid</dt><dd className="tabular-nums">{inr(inv.amountPaid)}</dd></div>
            <div className="flex justify-between border-t pt-1 text-base"><dt className="font-semibold">Balance</dt><dd className="font-bold tabular-nums">{inr(inv.balance)}</dd></div>
          </dl>
          <h3 className="mt-6 mb-2 text-sm font-semibold">Payments</h3>
          {inv.payments.length === 0 ? <p className="text-sm text-slate-500">No payments yet.</p> : (
            <Table>
              <thead><tr><th>Date</th><th>Method</th><th>Amount</th><th>Status</th><th /></tr></thead>
              <tbody>{inv.payments.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(p.paidAt ?? p.createdAt)}</td>
                  <td>{titleCase(p.method)}<div className="font-mono text-xs text-slate-500">{p.gatewayPaymentId ?? p.referenceNo ?? ""}</div></td>
                  <td className="tabular-nums">{inr(p.amount)}{Number(p.refundedAmount) > 0 && <div className="text-xs text-red-600">refunded {inr(p.refundedAmount)}</div>}</td>
                  <td><StatusBadge status={p.status} />{p.failureReason && <div className="text-xs text-red-600">{p.failureReason}</div>}</td>
                  <td className="whitespace-nowrap">
                    {p.receipt && <Button size="sm" variant="ghost" href={`/api/payments/${p.id}/receipt`}><Download className="size-4" /> {p.receipt.receiptNo}</Button>}
                    {can("payments.refund") && ["CAPTURED", "PARTIALLY_REFUNDED"].includes(p.status) && <Button size="sm" variant="ghost" onClick={() => setRefund(p)}><Undo2 className="size-4" /> Refund</Button>}
                  </td>
                </tr>
              ))}</tbody>
            </Table>
          )}
          {refund && <RefundModal payment={refund} onClose={() => setRefund(null)} onDone={() => { setRefund(null); done(); }} />}
        </>
      )}
    </Modal>
  );
}
