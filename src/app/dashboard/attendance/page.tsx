"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCheck, Download } from "lucide-react";
import { useApi, post, qs } from "@/lib/api";
import { fmtDate, fmtDateTime, todayIso, titleCase } from "@/lib/format";
import { Alert, Button, Card, CardHeader, Empty, ErrorState, Input, Loading, PageHeader, StatusBadge, Table, Tabs, useAction } from "@/components/ui";
import { SectionSelect } from "@/components/app/SectionSelect";
import { useCan } from "@/components/app/AppShell";

type Roster = { section: { id: string; name: string }; alreadyMarked: boolean; students: { id: string; firstName: string; lastName: string; admissionNo: string; rollNo: number; status: string | null; remark: string | null }[] };
type Result = { saved: number; counts: Record<string, number>; absenceAlertsScheduled: number; alertsCancelled: number; notifyAt: string };
const ST = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
const tone: Record<string, string> = { PRESENT: "bg-emerald-600 border-emerald-600", ABSENT: "bg-red-600 border-red-600", LATE: "bg-amber-500 border-amber-500", LEAVE: "bg-violet-600 border-violet-600" };

function Mark() {
  const can = useCan();
  const admin = can("attendance.manage");
  const sp = useSearchParams();
  const { data: dash } = useApi<{ teacher?: { classSections: { id: string }[]; assignments: { sectionId: string }[] } }>(admin ? null : "/api/dashboard");
  const only = useMemo(() => (admin ? undefined : dash?.teacher ? [...new Set([...dash.teacher.classSections.map((s) => s.id), ...dash.teacher.assignments.map((a) => a.sectionId)])] : []), [admin, dash]);
  const [sectionId, setSectionId] = useState(sp.get("section") ?? "");
  useEffect(() => { if (!sectionId && dash?.teacher?.classSections[0]) setSectionId(dash.teacher.classSections[0].id); }, [dash, sectionId]);
  const [date, setDate] = useState(todayIso());
  const { data, error, mutate } = useApi<Roster>(sectionId ? `/api/attendance/roster${qs({ sectionId, date })}` : null);
  const [marks, setMarks] = useState<Record<string, { status: string; remark: string }>>({});
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => { if (data) { setMarks(Object.fromEntries(data.students.map((s) => [s.id, { status: s.status ?? "PRESENT", remark: s.remark ?? "" }]))); setResult(null); } }, [data]);
  const submit = useAction(() => post<Result>("/api/attendance", { sectionId, date, entries: Object.entries(marks).map(([studentId, m]) => ({ studentId, status: m.status, remark: m.remark || undefined })) }), { success: "Attendance saved", onDone: (r) => { setResult(r); mutate(); } });
  const counts = Object.values(marks).reduce<Record<string, number>>((m, x) => ((m[x.status] = (m[x.status] ?? 0) + 1), m), {});
  const past = date !== todayIso();
  return (
    <>
      <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <div><label className="label">Section</label><SectionSelect value={sectionId} onChange={setSectionId} only={only} className="w-56" /></div>
        <div><label className="label" htmlFor="att-date">Date</label><Input id="att-date" type="date" value={date} max={todayIso()} disabled={!admin} onChange={(e) => setDate(e.target.value)} className="w-44" /></div>
        {!admin && <p className="pb-2 text-xs text-slate-500">Teachers mark today only; past corrections are done by the office.</p>}
      </Card>
      {past && admin && <Alert tone="warning" className="mb-4">You are correcting a past date. Every change is recorded in the audit log, and absence alerts for students marked present again are cancelled if not yet sent.</Alert>}
      {result && (
        <Alert tone="success" className="mb-4" title={`Saved ${result.saved} records`}>
          {Object.entries(result.counts).map(([k, v]) => `${titleCase(k)}: ${v}`).join(" · ")}.{" "}
          {result.absenceAlertsScheduled > 0 ? `${result.absenceAlertsScheduled} absence alert(s) scheduled for ${fmtDateTime(result.notifyAt)}.` : "No new absence alerts."}
          {result.alertsCancelled > 0 && ` ${result.alertsCancelled} pending alert(s) cancelled after correction.`}{" "}
          <Link href="/dashboard/notifications?eventType=STUDENT_ABSENT" className="underline">Track delivery</Link>
        </Alert>
      )}
      {error ? <ErrorState error={error} retry={() => mutate()} /> : !sectionId ? <Card><Empty title={only && only.length === 0 ? "You have no assigned sections" : "Select a section"} /></Card> : !data ? <Loading /> : (
        <Card>
          <CardHeader
            title={`${data.section.name} · ${fmtDate(date, { weekday: "long", day: "numeric", month: "long" })}`}
            description={data.alreadyMarked ? "Already marked — saving updates the records." : "Not marked yet. Everyone defaults to Present."}
            actions={<Button size="sm" variant="outline" onClick={() => setMarks(Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, { ...v, status: "PRESENT" }])))}><CheckCheck className="size-4" /> All present</Button>}
          />
          <div className="flex flex-wrap gap-4 px-5 pb-3 text-sm">{ST.map((s) => <span key={s}><StatusBadge status={s} /> <span className="tabular-nums font-semibold">{counts[s] ?? 0}</span></span>)}</div>
          <Table>
            <thead><tr><th>Roll</th><th>Student</th><th>Status</th><th>Remark</th></tr></thead>
            <tbody>{data.students.map((s) => (
              <tr key={s.id}>
                <td className="tabular-nums">{s.rollNo}</td>
                <td className="font-medium">{s.firstName} {s.lastName}<div className="font-mono text-xs font-normal text-slate-400">{s.admissionNo}</div></td>
                <td>
                  <div className="flex gap-1" role="radiogroup" aria-label={`Status for ${s.firstName}`}>
                    {ST.map((st) => (
                      <button key={st} role="radio" aria-checked={marks[s.id]?.status === st} onClick={() => setMarks({ ...marks, [s.id]: { ...marks[s.id], status: st } })}
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${marks[s.id]?.status === st ? `${tone[st]} text-white` : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                        {st[0]}<span className="sr-only sm:not-sr-only">{st.slice(1).toLowerCase()}</span>
                      </button>
                    ))}
                  </div>
                </td>
                <td><Input value={marks[s.id]?.remark ?? ""} onChange={(e) => setMarks({ ...marks, [s.id]: { ...marks[s.id], remark: e.target.value } })} className="h-8 max-w-56 text-xs" placeholder="Optional" aria-label="Remark" /></td>
              </tr>
            ))}</tbody>
          </Table>
          <div className="flex justify-end border-t border-slate-100 p-4"><Button loading={submit.loading} disabled={!data.students.length} onClick={() => submit.run()}>{data.alreadyMarked ? "Update attendance" : "Submit attendance"}</Button></div>
        </Card>
      )}
    </>
  );
}

type Daily = { bySection: { sectionId: string; name: string; enrolled: number; marked: number; present: number; absent: number; late: number; leave: number; percentage: number }[]; absentees: { studentId: string; name: string; admissionNo: string; section?: string; remark: string | null }[]; late: Daily["absentees"] };
function Overview() {
  const [date, setDate] = useState(todayIso());
  const { data, error } = useApi<Daily>(`/api/attendance/daily?date=${date}`);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className="w-44" aria-label="Date" />
        <Button variant="outline" size="sm" href={`/api/reports/attendance-daily${qs({ date, format: "xlsx" })}`}><Download className="size-4" /> Excel</Button>
        <Button variant="outline" size="sm" href={`/api/reports/attendance-daily${qs({ date, format: "pdf" })}`}><Download className="size-4" /> PDF</Button>
        <Link href="/dashboard/reports" className="text-sm text-brand-700 hover:underline">Monthly & student reports →</Link>
      </div>
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="By section" />
            <Table><thead><tr><th>Section</th><th>Marked</th><th>Present</th><th>Absent</th><th>Late</th><th>Leave</th><th>%</th></tr></thead>
              <tbody>{data.bySection.map((s) => (
                <tr key={s.sectionId}><td className="font-medium">{s.name}</td><td>{s.marked ? `${s.marked}/${s.enrolled}` : <span className="text-amber-700">Not marked</span>}</td><td>{s.present}</td><td>{s.absent}</td><td>{s.late}</td><td>{s.leave}</td><td className="font-semibold tabular-nums">{s.marked ? `${s.percentage}%` : "—"}</td></tr>
              ))}</tbody>
            </Table>
          </Card>
          <Card className="h-fit">
            <CardHeader title={`Absent (${data.absentees.length})`} />
            {data.absentees.length === 0 ? <Empty title="No absentees" /> : (
              <ul className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
                {data.absentees.map((a) => <li key={a.studentId} className="px-5 py-2 text-sm"><Link href={`/dashboard/students/${a.studentId}`} className="font-medium text-brand-700 hover:underline">{a.name}</Link><p className="text-xs text-slate-500">{a.section}{a.remark && ` · ${a.remark}`}</p></li>)}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function Inner() {
  const can = useCan();
  const [tab, setTab] = useState<"mark" | "overview">("mark");
  return (
    <>
      <PageHeader title="Attendance" description="Absence alerts are sent to parents at the configured time (School settings) — once per student per day." />
      {can("attendance.manage") && <Tabs tabs={[{ value: "mark", label: "Mark / correct" }, { value: "overview", label: "Daily overview" }]} value={tab} onChange={setTab} />}
      {tab === "mark" ? <Mark /> : <Overview />}
    </>
  );
}
export default function AttendancePage() { return <Suspense><Inner /></Suspense>; }
