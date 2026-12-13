"use client";
import Link from "next/link";
import { Download } from "lucide-react";
import { useApi, qs } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { Button, Card, Empty, ErrorState, Input, Loading, PageHeader, Pagination, Select, StatusBadge, Table } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";

type Row = { id: string; applicationNo: string; studentFirstName: string; studentLastName: string; className?: string; primaryContactName: string; mobile: string; status: string; createdAt: string };
const STATUSES = ["SUBMITTED", "UNDER_REVIEW", "DOCUMENTS_REQUESTED", "APPROVED", "REJECTED", "ENROLLED"];

export default function AdmissionsPage() {
  const [f, set] = useFilters({ status: "", q: "" });
  const { data, error, mutate } = useApi<{ items: Row[]; total: number; counts: Record<string, number> }>(`/api/admissions${qs({ ...f, pageSize: 25 })}`);
  return (
    <>
      <PageHeader
        title="Admission applications"
        description="Review, approve and enrol online applications"
        actions={<Button variant="outline" href={`/api/reports/admissions${qs({ format: "xlsx", status: f.status })}`}><Download className="size-4" /> Export Excel</Button>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <button onClick={() => set({ status: "" })} className={`chip ${!f.status ? "chip-active" : ""}`}>All</button>
        {STATUSES.map((s) => (
          <button key={s} onClick={() => set({ status: s })} className={`chip ${f.status === s ? "chip-active" : ""}`}>
            {s.replace(/_/g, " ").toLowerCase()} <span className="ml-1 text-slate-400">{data?.counts[s] ?? 0}</span>
          </button>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Search application no, name, mobile…" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-sm" aria-label="Search" />
          <Select value={f.status} onChange={(e) => set({ status: e.target.value })} className="max-w-48" aria-label="Status">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
          </Select>
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No applications found" /> : (
          <>
            <Table>
              <thead><tr><th>Application</th><th>Student</th><th>Class</th><th>Contact</th><th>Submitted</th><th>Status</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id}>
                    <td><Link className="font-mono font-medium text-brand-700 hover:underline" href={`/dashboard/admissions/${a.id}`}>{a.applicationNo}</Link></td>
                    <td className="font-medium">{a.studentFirstName} {a.studentLastName}</td>
                    <td>{a.className}</td>
                    <td>{a.primaryContactName}<div className="text-xs text-slate-500">{a.mobile}</div></td>
                    <td>{fmtDate(a.createdAt)}</td>
                    <td><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={f.page} pageSize={25} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
    </>
  );
}
