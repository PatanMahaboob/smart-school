"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CreditCard, Download, ShieldCheck } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { fmtDate, fmtDateTime, inr, titleCase } from "@/lib/format";
import { Alert, Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, StatusBadge, Table, useToast } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useOverview } from "@/components/app/usePortal";
import { useCan } from "@/components/app/AppShell";

type Order = { keyId: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: { name: string; email?: string } };
type RzpResp = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: { error: { description: string } }) => void) => void } } }

function loadCheckout() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the Razorpay checkout. Check your connection and try again."));
    document.body.appendChild(s);
  });
}

type Outcome = { kind: "success" | "pending" | "failed" | "cancelled"; message: string };

function Inner() {
  const can = useCan();
  const toast = useToast();
  const sp = useSearchParams();
  const { data: o, error, mutate } = useOverview();
  const { data: gw } = useApi<{ configured: boolean; mode: string }>("/api/fees/gateway");
  const [payFor, setPayFor] = useState<{ id: string; title: string; balance: number } | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  useEffect(() => {
    const id = sp.get("invoice");
    const inv = o?.fees.invoices.find((i) => i.id === id && ["UNPAID", "PARTIAL"].includes(i.status));
    if (inv && gw?.configured) { setPayFor({ id: inv.id, title: inv.title, balance: Number(inv.balance) }); setAmount(String(Number(inv.balance))); }
  }, [sp, o, gw]);
  if (!can("portal.parent")) return <Alert tone="info">Fee details are available in the parent portal.</Alert>;
  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!o) return <Loading />;

  const pay = async () => {
    if (!payFor) return;
    setBusy(true); setOutcome(null);
    try {
      await loadCheckout();
      const order = await post<Order>("/api/payments/order", { invoiceId: payFor.id, amount: Number(amount) });
      const rzp = new window.Razorpay!({
        key: order.keyId, order_id: order.orderId, amount: order.amount, currency: order.currency, name: order.name, description: order.description, prefill: order.prefill,
        theme: { color: "#1d4ed8" },
        handler: async (r: RzpResp) => {
          // The browser callback alone is not proof of payment: the server verifies the signature and confirms with Razorpay.
          setOutcome({ kind: "pending", message: "Verifying your payment with the bank…" });
          try {
            const v = await post<{ status: string; paymentId: string }>("/api/payments/verify", { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature });
            if (v.status === "CAPTURED") setOutcome({ kind: "success", message: "Payment verified and received. Your receipt is ready below." });
            else if (v.status === "FAILED") setOutcome({ kind: "failed", message: "The bank reported this payment as failed. No money was taken; if it was, it will be refunded automatically by Razorpay." });
            else setOutcome({ kind: "pending", message: "Payment is still being confirmed by the bank. This page will update once it is verified — do not pay again." });
          } catch (e) {
            setOutcome({ kind: "pending", message: `We could not confirm the payment yet (${(e as Error).message}). It will be reconciled automatically — please do not pay again.` });
          }
          setPayFor(null);
          mutate();
        },
        modal: { ondismiss: () => { setBusy(false); setOutcome((x) => x ?? { kind: "cancelled", message: "Payment window closed. Nothing was charged." }); } },
      });
      rzp.on("payment.failed", (r) => setOutcome({ kind: "failed", message: r.error.description || "Payment failed" }));
      rzp.open();
    } catch (e) { toast.error(e); }
    setBusy(false);
  };

  const open = o.fees.invoices.filter((i) => ["UNPAID", "PARTIAL"].includes(i.status));
  return (
    <>
      <PageHeader title="Fees & payments" description={`${o.student.name} · ${o.student.className}`} />
      {gw && !gw.configured && <Alert tone="warning" className="mb-4" title="Online payment is not available yet">The school has not finished setting up online payments. Please pay at the school accounts office; your receipt will appear here.</Alert>}
      {gw?.configured && gw.mode === "test" && <Alert tone="info" className="mb-4" title="Sandbox mode">Online payments are in Razorpay test mode — no real money is charged.</Alert>}
      {outcome && <Alert tone={outcome.kind === "success" ? "success" : outcome.kind === "pending" ? "info" : outcome.kind === "failed" ? "error" : "warning"} className="mb-4">{outcome.message}</Alert>}
      <Card className="mb-4">
        <CardHeader title="Invoices" description={open.length ? `${inr(o.fees.outstandingTotal)} outstanding` : "Nothing due — thank you!"} />
        {o.fees.invoices.length === 0 ? <Empty title="No invoices" /> : (
          <Table>
            <thead><tr><th>Invoice</th><th>Due</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
            <tbody>{o.fees.invoices.map((i) => {
              const overdue = ["UNPAID", "PARTIAL"].includes(i.status) && new Date(i.dueDate) < new Date();
              return (
                <tr key={i.id}>
                  <td className="font-medium">{i.title}<div className="font-mono text-xs font-normal text-slate-400">{i.invoiceNo}</div>{Number(i.discountTotal) > 0 && <div className="text-xs text-emerald-700">Scholarship/discount −{inr(i.discountTotal)}</div>}{Number(i.lateFee) > 0 && <div className="text-xs text-red-600">Late fee +{inr(i.lateFee)}</div>}</td>
                  <td className={overdue ? "font-medium text-red-700" : ""}>{fmtDate(i.dueDate)}{overdue && <div className="text-xs">Overdue</div>}</td>
                  <td className="text-right tabular-nums">{inr(i.total)}</td>
                  <td className="text-right tabular-nums">{inr(i.amountPaid)}</td>
                  <td className="text-right font-semibold tabular-nums">{inr(i.balance)}</td>
                  <td><StatusBadge status={i.status} /></td>
                  <td>{["UNPAID", "PARTIAL"].includes(i.status) && <Button size="sm" disabled={!gw?.configured} title={gw?.configured ? undefined : "Online payment not configured"} onClick={() => { setPayFor({ id: i.id, title: i.title, balance: Number(i.balance) }); setAmount(String(Number(i.balance))); }}><CreditCard className="size-4" /> Pay</Button>}</td>
                </tr>
              );
            })}</tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title="Payment history & receipts" />
        {o.fees.payments.length === 0 ? <Empty title="No payments yet" /> : (
          <Table>
            <thead><tr><th>Date</th><th>For</th><th>Method</th><th className="text-right">Amount</th><th>Status</th><th /></tr></thead>
            <tbody>{o.fees.payments.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap">{fmtDateTime(p.paidAt)}</td>
                <td>{p.invoice.title}<div className="font-mono text-xs text-slate-400">{p.invoice.invoiceNo}</div></td>
                <td>{titleCase(p.method)}</td>
                <td className="text-right tabular-nums">{inr(p.amount)}{Number(p.refundedAmount) > 0 && <div className="text-xs text-slate-500">refunded {inr(p.refundedAmount)}</div>}</td>
                <td><StatusBadge status={p.status} /></td>
                <td>{p.receipt && <Button size="sm" variant="ghost" href={`/api/payments/${p.id}/receipt`}><Download className="size-4" /> {p.receipt.receiptNo}</Button>}</td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Modal open={!!payFor} onClose={() => setPayFor(null)} title={`Pay — ${payFor?.title ?? ""}`} size="sm" footer={<><Button variant="ghost" onClick={() => setPayFor(null)}>Cancel</Button><Button loading={busy} disabled={!(Number(amount) >= 1 && Number(amount) <= (payFor?.balance ?? 0))} onClick={pay}>Pay {inr(amount)}</Button></>}>
        <Field label={`Amount (balance ${inr(payFor?.balance ?? 0)})`} hint="You can pay part of the balance if the school allows it"><Input type="number" min={1} max={payFor?.balance} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><ShieldCheck className="size-4 text-emerald-600" /> Secure payment by Razorpay (UPI, cards, net banking, wallets). The school never sees your card details.</p>
      </Modal>
    </>
  );
}
export default function Page() { return <PortalGate><Suspense><Inner /></Suspense></PortalGate>; }
