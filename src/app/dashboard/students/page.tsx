"use client";
import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { useApi, qs } from "@/lib/api";
import { Button, Card, Empty, ErrorState, Input, Loading, PageHeader, Pagination, StatusBadge, Table } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";
import { SectionSelect } from "@/components/app/SectionSelect";
import { useCan } from "@/components/app/AppShell";

type Row = { id: string; admissionNo: string; name: string; gender: string; status: string; className: string; rollNo?: number; parentName?: string; parentPhone?: string };

export default function StudentsPage() {
  const can = useCan();
  const [f, set] = useFilters({ q: "", sectionId: "" });
  const { data, error, mutate } = useApi<{ items: Row[]; total: number }>(`/api/students${qs({ ...f, pageSize: 25 })}`);
  return (
    <>
      <PageHeader
        title="Students"
        description={can("students.read") ? "All enrolled students for the current academic year" : "Students in your assigned sections"}
        actions={<>
          {can("reports.read") && <Button variant="outline" href={`/api/reports/students${qs({ format: "xlsx", sectionId: f.sectionId })}`}><Download className="size-4" /> Export</Button>}
          {can("students.write") && <Button href="/dashboard/students/new"><Plus className="size-4" /> Register student</Button>}
        </>}
      />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Search name, admission no, parent phone…" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-sm" aria-label="Search" />
          <SectionSelect value={f.sectionId} onChange={(sectionId) => set({ sectionId })} allowAll className="max-w-56" />
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No students found" /> : (
          <>
            <Table>
              <thead><tr><th>Admission no</th><th>Name</th><th>Class</th><th>Roll</th><th>Parent</th><th>Status</th></tr></thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <td className="font-mono text-xs">{s.admissionNo}</td>
                    <td><Link className="font-medium text-brand-700 hover:underline" href={`/dashboard/students/${s.id}`}>{s.name}</Link></td>
                    <td>{s.className}</td>
                    <td className="tabular-nums">{s.rollNo ?? "—"}</td>
                    <td>{s.parentName ?? "—"}{s.parentPhone && <div className="text-xs text-slate-500">{s.parentPhone}</div>}</td>
                    <td><StatusBadge status={s.status} /></td>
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
