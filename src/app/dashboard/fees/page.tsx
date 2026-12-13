"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { useApi, qs } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import { Button, Card, Empty, ErrorState, Input, Loading, PageHeader, Pagination, Select, Stat, StatusBadge, Table } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";
import { SectionSelect } from "@/components/app/SectionSelect";
import { InvoiceModal } from "@/components/app/InvoiceModal";

type Row = { id: string; invoiceNo: string; title: string; dueDate: string; total: string; amountPaid: string; balance: string; status: string; student: { id: string; firstName: string; lastName: string; admissionNo: string } };

function Inner() {
  const sp = useSearchParams();
  const [f, set] = useFilters({ q: sp.get("q") ?? "", status: sp.get("status") ?? "", sectionId: "", overdue: "" });
  const { data, error, mutate } = useApi<{ items: Row[]; total: number; totals: { billed: string; collected: string; outstanding: string } }>(`/api/fees/invoices${qs({ ...f, pageSize: 25 })}`);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Fee invoices" description="Record counter payments, send reminders and issue refunds" actions={<>
        <Button variant="outline" href={`/api/reports/fee-outstanding${qs({ format: "xlsx", sectionId: f.sectionId, overdueOnly: f.overdue })}`}><Download className="size-4" /> Outstanding (Excel)</Button>
      </>} />
      {data && <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Stat label="Billed (filtered)" value={inr(data.totals.billed)} />
        <Stat label="Collected" value={inr(data.totals.collected)} tone="green" />
        <Stat label="Outstanding" value={inr(data.totals.outstanding)} tone="red" />
      </div>}
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Invoice no, student name or admission no…" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-sm" aria-label="Search" />
          <Select value={f.status} onChange={(e) => set({ status: e.target.value })} className="max-w-40" aria-label="Status"><option value="">All statuses</option>{["UNPAID", "PARTIAL", "PAID", "CANCELLED"].map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</Select>
          <SectionSelect value={f.sectionId} onChange={(sectionId) => set({ sectionId })} allowAll className="max-w-52" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.overdue === "1"} onChange={(e) => set({ overdue: e.target.checked ? "1" : "" })} /> Overdue only</label>
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No invoices match" /> : (
          <>
            <Table>
              <thead><tr><th>Invoice</th><th>Student</th><th>Fee</th><th>Due</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Status</th></tr></thead>
              <tbody>{data.items.map((i) => {
                const overdue = ["UNPAID", "PARTIAL"].includes(i.status) && new Date(i.dueDate) < new Date();
                return (
                  <tr key={i.id} className="cursor-pointer" onClick={() => setOpen(i.id)}>
                    <td><button className="font-mono text-xs font-medium text-brand-700 hover:underline">{i.invoiceNo}</button></td>
                    <td className="font-medium">{i.student.firstName} {i.student.lastName}<div className="font-mono text-xs font-normal text-slate-400">{i.student.admissionNo}</div></td>
                    <td>{i.title}</td>
                    <td className={`whitespace-nowrap ${overdue ? "font-medium text-red-700" : ""}`}>{fmtDate(i.dueDate)}</td>
                    <td className="text-right tabular-nums">{inr(i.total)}</td>
                    <td className="text-right font-semibold tabular-nums">{inr(i.balance)}</td>
                    <td><StatusBadge status={i.status} /></td>
                  </tr>
                );
              })}</tbody>
            </Table>
            <Pagination page={f.page} pageSize={25} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      {open && <InvoiceModal id={open} onClose={() => setOpen(null)} onChanged={() => mutate()} />}
    </>
  );
}
export default function FeesPage() { return <Suspense><Inner /></Suspense>; }
