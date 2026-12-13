"use client";
import { use, useState } from "react";
import { Download, Pencil } from "lucide-react";
import { useApi, patch } from "@/lib/api";
import { fmtDate, inr, titleCase } from "@/lib/format";
import { Badge, Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Stat, StatusBadge, Table, Tabs, useAction } from "@/components/ui";
import { SectionSelect } from "@/components/app/SectionSelect";
import { useCan } from "@/components/app/AppShell";

type Profile = {
  id: string; admissionNo: string; firstName: string; lastName: string; dob: string; gender: string; bloodGroup: string | null; nationality: string; address: string | null; status: string; joinedOn: string;
  enrollment: { sectionId: string; rollNo: number; section: { name: string; class: { name: string } } } | null;
  parents: { id: string; name: string; relation: string; isPrimary: boolean; phone?: string; email?: string | null; whatsappOptIn: boolean; occupation: string | null }[];
  attendance: { present: number; absent: number; late: number; leave: number; total: number; percentage: number | null };
  invoices: { id: string; invoiceNo: string; title: string; dueDate: string; total: string; amountPaid: string; status: string; balance: number }[];
};
type Results = { id: string; percentage: string; grade: string; result: string; rank: number | null; totalObtained: string; totalMax: string; examination: { id: string; name: string; status: string; endDate: string } }[];
type Hist = { summary: Profile["attendance"]; history: { date: string; status: string; remark: string | null }[] };

export default function StudentDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const [tab, setTab] = useState<"overview" | "attendance" | "results" | "fees">("overview");
  const { data: s, error, mutate } = useApi<Profile>(`/api/students/${id}`);
  const { data: att } = useApi<Hist>(tab === "attendance" ? `/api/attendance/student/${id}` : null);
  const { data: res } = useApi<Results>(tab === "results" ? `/api/portal/students/${id}/results` : null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ status: "", sectionId: "", rollNo: "" });
  const save = useAction(() => patch(`/api/students/${id}`, { status: form.status, sectionId: form.sectionId || undefined, rollNo: form.rollNo ? Number(form.rollNo) : undefined }), { success: "Student updated", onDone: () => { setEdit(false); mutate(); } });

  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!s) return <Loading />;
  const tabs = [{ value: "overview" as const, label: "Overview" }, { value: "attendance" as const, label: "Attendance" }, { value: "results" as const, label: "Results" }, ...(can("fees.read") || can("students.read") ? [{ value: "fees" as const, label: "Fees" }] : [])];
  return (
    <>
      <PageHeader
        title={`${s.firstName} ${s.lastName}`}
        description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{s.admissionNo}</span>{s.enrollment && <> · {s.enrollment.section.class.name} - {s.enrollment.section.name} · Roll {s.enrollment.rollNo}</>} <StatusBadge status={s.status} /></span>}
        actions={can("students.write") && <Button variant="outline" onClick={() => { setForm({ status: s.status, sectionId: s.enrollment?.sectionId ?? "", rollNo: String(s.enrollment?.rollNo ?? "") }); setEdit(true); }}><Pencil className="size-4" /> Edit</Button>}
      />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Details" />
            <dl className="grid gap-x-8 gap-y-2 px-5 pb-5 text-sm sm:grid-cols-2">
              {[["Date of birth", fmtDate(s.dob)], ["Gender", titleCase(s.gender)], ["Blood group", s.bloodGroup ?? "—"], ["Nationality", s.nationality], ["Joined", fmtDate(s.joinedOn)], ["Address", s.address ?? "—"]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-slate-50 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Stat label="Attendance (this year)" value={s.attendance.percentage === null ? "—" : `${s.attendance.percentage}%`} sub={`${s.attendance.absent} absent · ${s.attendance.late} late of ${s.attendance.total} days`} tone="green" />
          <Card className="lg:col-span-3">
            <CardHeader title="Parents / guardians" />
            <ul className="divide-y divide-slate-100">
              {s.parents.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <span className="font-medium">{p.name}</span><Badge>{titleCase(p.relation)}</Badge>{p.isPrimary && <Badge tone="blue">Primary</Badge>}
                  {p.phone && <span className="text-slate-500">{p.phone}</span>}{p.email && <span className="text-slate-500">{p.email}</span>}
                  <Badge tone={p.whatsappOptIn ? "green" : "gray"}>WhatsApp {p.whatsappOptIn ? "opted in" : "not opted in"}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      {tab === "attendance" && (!att ? <Loading /> : (
        <Card>
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-5">
            {[["Present", att.summary.present], ["Late", att.summary.late], ["Absent", att.summary.absent], ["Leave", att.summary.leave], ["Attendance", att.summary.percentage === null ? "—" : `${att.summary.percentage}%`]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-xl font-semibold tabular-nums">{v}</p></div>
            ))}
          </div>
          {att.history.length === 0 ? <Empty title="No attendance records yet" /> : (
            <Table><thead><tr><th>Date</th><th>Status</th><th>Remark</th></tr></thead>
              <tbody>{att.history.slice(0, 120).map((h) => <tr key={h.date}><td>{fmtDate(h.date, { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</td><td><StatusBadge status={h.status} /></td><td>{h.remark ?? ""}</td></tr>)}</tbody>
            </Table>
          )}
        </Card>
      ))}
      {tab === "results" && (!res ? <Loading /> : res.length === 0 ? <Card><Empty title="No results yet" /></Card> : (
        <Card>
          <Table><thead><tr><th>Examination</th><th>Marks</th><th>%</th><th>Grade</th><th>Rank</th><th>Result</th><th>Status</th><th /></tr></thead>
            <tbody>{res.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.examination.name}</td><td className="tabular-nums">{Number(r.totalObtained)}/{Number(r.totalMax)}</td><td className="tabular-nums">{Number(r.percentage)}</td>
                <td>{r.grade}</td><td>{r.rank ?? "—"}</td><td><StatusBadge status={r.result} /></td><td><StatusBadge status={r.examination.status} /></td>
                <td><Button size="sm" variant="ghost" href={`/api/report-cards/pdf?examId=${r.examination.id}&studentId=${id}`}><Download className="size-4" /> PDF</Button></td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
      ))}
      {tab === "fees" && (
        <Card>
          {s.invoices.length === 0 ? <Empty title="No invoices" /> : (
            <Table><thead><tr><th>Invoice</th><th>Title</th><th>Due</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
              <tbody>{s.invoices.map((i) => (
                <tr key={i.id}><td className="font-mono text-xs">{i.invoiceNo}</td><td>{i.title}</td><td>{fmtDate(i.dueDate)}</td><td className="tabular-nums">{inr(i.total)}</td><td className="tabular-nums">{inr(i.amountPaid)}</td><td className="font-semibold tabular-nums">{inr(i.balance)}</td><td><StatusBadge status={i.status} /></td></tr>
              ))}</tbody>
            </Table>
          )}
          {can("fees.read") && <div className="border-t border-slate-100 p-4"><Button size="sm" variant="outline" href={`/dashboard/fees?q=${s.admissionNo}`}>Manage in Invoices</Button></div>}
        </Card>
      )}
      <Modal open={edit} onClose={() => setEdit(false)} title="Edit student" footer={<><Button variant="ghost" onClick={() => setEdit(false)}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save</Button></>}>
        <div className="space-y-4">
          <Field label="Status" hint="Inactive / transferred / alumni students lose portal access"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{["ACTIVE", "INACTIVE", "TRANSFERRED", "ALUMNI"].map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</Select></Field>
          <Field label="Section"><SectionSelect value={form.sectionId} onChange={(v) => setForm({ ...form, sectionId: v })} /></Field>
          <Field label="Roll no"><Input type="number" value={form.rollNo} onChange={(e) => setForm({ ...form, rollNo: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}
