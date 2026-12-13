"use client";
import { useState } from "react";
import { Download, Undo2 } from "lucide-react";
import { useApi, qs } from "@/lib/api";
import { fmtDateTime, inr, titleCase } from "@/lib/format";
import { Alert, Button, Card, Empty, ErrorState, Input, Loading, PageHeader, Pagination, Select, StatusBadge, Table } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";
import { RefundModal, type Payment } from "@/components/app/InvoiceModal";
import { useCan } from "@/components/app/AppShell";

type Row = Payment & { invoice: { invoiceNo: string; student: { firstName: string; lastName: string; admissionNo: string } } };

export default function PaymentsPage() {
  const can = useCan();
  const [f, set] = useFilters({ q: "", status: "", method: "" });
  const { data, error, mutate } = useApi<{ items: Row[]; total: number }>(`/api/fees/payments${qs({ ...f, pageSize: 25 })}`);
  const { data: gw } = useApi<{ configured: boolean; mode: string | null; keyId?: string | null }>("/api/fees/gateway");
  const [refund, setRefund] = useState<Payment | null>(null);
  return (
    <>
      <PageHeader title="Payments" description="Online payments are marked successful only after Razorpay signature or webhook verification." actions={<Button variant="outline" href={`/api/reports/fee-collection${qs({ format: "xlsx" })}`}><Download className="size-4" /> Collection report</Button>} />
      {gw && !gw.configured && <Alert tone="warning" className="mb-4" title="Online payments: configuration required">Razorpay keys are not set, so parents cannot pay online yet. Add them in Integrations. Counter payments still work.</Alert>}
      {gw?.configured && gw.mode === "test" && <Alert tone="info" className="mb-4" title="Razorpay sandbox (test mode)">Payments use Razorpay test keys — no real money moves.</Alert>}
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Payment id, order id, reference, invoice or receipt no…" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-sm" aria-label="Search" />
          <Select value={f.status} onChange={(e) => set({ status: e.target.value })} className="max-w-44" aria-label="Status"><option value="">All statuses</option>{["CREATED", "CAPTURED", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
          <Select value={f.method} onChange={(e) => set({ method: e.target.value })} className="max-w-44" aria-label="Method"><option value="">All methods</option>{["RAZORPAY", "CASH", "CHEQUE", "BANK_TRANSFER", "UPI_OFFLINE"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No payments" /> : (
          <>
            <Table>
              <thead><tr><th>Date</th><th>Student / invoice</th><th>Method</th><th className="text-right">Amount</th><th>Status</th><th>Verified via</th><th /></tr></thead>
              <tbody>{data.items.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(p.paidAt ?? p.createdAt)}</td>
                  <td className="font-medium">{p.invoice.student.firstName} {p.invoice.student.lastName}<div className="font-mono text-xs font-normal text-slate-400">{p.invoice.invoiceNo}</div></td>
                  <td>{titleCase(p.method)}<div className="font-mono text-xs text-slate-400">{p.gatewayPaymentId ?? p.gatewayOrderId ?? p.referenceNo ?? ""}</div></td>
                  <td className="text-right tabular-nums">{inr(p.amount)}{Number(p.refundedAmount) > 0 && <div className="text-xs text-red-600">− {inr(p.refundedAmount)}</div>}</td>
                  <td><StatusBadge status={p.status} />{p.status === "CREATED" && <div className="text-xs text-slate-500">awaiting verification</div>}</td>
                  <td className="text-xs text-slate-500">{p.verifiedVia ? titleCase(p.verifiedVia) : "—"}</td>
                  <td className="whitespace-nowrap">
                    {p.receipt && <Button size="sm" variant="ghost" href={`/api/payments/${p.id}/receipt`}><Download className="size-4" /> Receipt</Button>}
                    {can("payments.refund") && ["CAPTURED", "PARTIALLY_REFUNDED"].includes(p.status) && <Button size="sm" variant="ghost" onClick={() => setRefund(p)}><Undo2 className="size-4" /> Refund</Button>}
                  </td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={f.page} pageSize={25} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      {refund && <RefundModal payment={refund} onClose={() => setRefund(null)} onDone={() => { setRefund(null); mutate(); }} />}
    </>
  );
}
