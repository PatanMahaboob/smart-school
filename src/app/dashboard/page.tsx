"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangle, BellRing, CalendarCheck, CalendarOff, ClipboardList, FileText, GraduationCap, IndianRupee, School, Users, Wallet } from "lucide-react";
import { useApi } from "@/lib/api";
import { inr, fmtDate } from "@/lib/format";
import { Alert, Card, CardHeader, Empty, ErrorState, Loading, PageHeader, Stat, Badge, Button } from "@/components/ui";
import { ChartBox, SimpleBar, SimpleLine, PairedBar } from "@/components/app/charts";
import { useMe } from "@/components/app/AppShell";

type Admin = {
  academicYear: string;
  kpis: { students: number; teachers: number; staff: number; classes: number; admissions: { new: number; pending: number; approved: number; rejected: number }; attendanceToday: { marked: number; present: number; absent: number; late: number; percentage: number | null }; fees: { billed: number; collected: number; outstanding: number; monthRevenue: number }; pendingLeaves: number; failedNotifications: number };
  charts: { monthlyFees: { month: string; amount: number }[]; attendanceTrend: { date: string; percentage: number }[]; classDistribution: { name: string; students: number }[]; admissionTrend: { month: string; applications: number }[]; examPerformance: { exam: string; average: number; passRate: number }[]; outstandingByClass: { name: string; outstanding: number }[] };
  upcomingDues: { id: string; invoiceNo: string; student: string; admissionNo: string; dueDate: string; balance: number }[];
};
type Teacher = {
  teacher: { name: string } | null;
  classSections: { id: string; name: string; attendanceMarked: boolean }[];
  assignments: { sectionId: string; section: string; subject: string }[];
  timetable: { period: number; startTime: string; endTime: string; section: string; subject: string }[];
  homework: { id: string; title: string; dueDate: string; _count: { submissions: number } }[];
  pendingMarks: { examSubjectId: string; exam: string; subject: string; sectionId: string; section: string }[];
};

const lakh = (v: number) => (v >= 1e5 ? `₹${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `₹${(v / 1e3).toFixed(0)}k` : `₹${v}`);

function AdminView({ d }: { d: Admin }) {
  const k = d.kpis;
  const collectedPct = k.fees.billed ? Math.round((k.fees.collected / k.fees.billed) * 100) : 0;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Students" value={k.students.toLocaleString("en-IN")} sub={`${k.classes} classes · ${d.academicYear}`} icon={GraduationCap} />
        <Stat label="Teachers / staff" value={`${k.teachers} / ${k.staff}`} sub={`${k.pendingLeaves} leave request(s) pending`} icon={Users} tone="purple" />
        <Stat label="Attendance today" value={k.attendanceToday.percentage === null ? "—" : `${k.attendanceToday.percentage}%`} sub={k.attendanceToday.marked ? `${k.attendanceToday.absent} absent · ${k.attendanceToday.late} late` : "Not marked yet"} icon={CalendarCheck} tone="green" />
        <Stat label="Admissions" value={k.admissions.pending} sub={`pending · ${k.admissions.approved} approved · ${k.admissions.rejected} rejected`} icon={FileText} tone="amber" />
        <Stat label="Fees collected" value={inr(k.fees.collected)} sub={`${collectedPct}% of ${inr(k.fees.billed)} billed`} icon={Wallet} tone="green" />
        <Stat label="Outstanding" value={inr(k.fees.outstanding)} sub="across all open invoices" icon={IndianRupee} tone="red" />
        <Stat label="This month" value={inr(k.fees.monthRevenue)} sub="net revenue received" icon={IndianRupee} />
        <Stat label="Notifications" value={k.failedNotifications} sub="failed / not configured (7 days)" icon={BellRing} tone={k.failedNotifications ? "amber" : "green"} />
      </div>
      {k.failedNotifications > 0 && (
        <Alert tone="warning" className="mt-4" title="Some notifications were not delivered">
          Check <Link href="/dashboard/notifications" className="font-medium underline">Notifications</Link> — messaging may need configuration in Integrations.
        </Alert>
      )}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ChartBox title="Monthly fee collection" sub="Net of refunds, last 12 months" table={{ head: ["Month", "Amount"], rows: d.charts.monthlyFees.map((m) => [m.month, inr(m.amount)]) }}>
          <SimpleBar data={d.charts.monthlyFees} x="month" y="amount" name="Collected" fmt={lakh} />
        </ChartBox>
        <ChartBox title="Attendance trend" sub="Daily % present (incl. late), last 30 days" table={{ head: ["Date", "%"], rows: d.charts.attendanceTrend.map((a) => [a.date, a.percentage]) }}>
          <SimpleLine data={d.charts.attendanceTrend} x="date" y="percentage" name="Present" fmt={(v) => `${v}%`} domain={[60, 100]} />
        </ChartBox>
        <ChartBox title="Students by class" table={{ head: ["Class", "Students"], rows: d.charts.classDistribution.map((c) => [c.name, c.students]) }}>
          <SimpleBar data={d.charts.classDistribution} x="name" y="students" name="Students" />
        </ChartBox>
        <ChartBox title="Outstanding fees by class" table={{ head: ["Class", "Outstanding"], rows: d.charts.outstandingByClass.map((c) => [c.name, inr(c.outstanding)]) }}>
          <SimpleBar data={d.charts.outstandingByClass} x="name" y="outstanding" name="Outstanding" fmt={lakh} />
        </ChartBox>
        <ChartBox title="Admission applications" sub="Per month, last 12 months" table={{ head: ["Month", "Applications"], rows: d.charts.admissionTrend.map((a) => [a.month, a.applications]) }}>
          <SimpleBar data={d.charts.admissionTrend} x="month" y="applications" name="Applications" />
        </ChartBox>
        <ChartBox title="Examination performance" sub="Average % and pass rate % per exam" table={{ head: ["Exam", "Average %", "Pass %"], rows: d.charts.examPerformance.map((e) => [e.exam, e.average, e.passRate]) }}>
          {d.charts.examPerformance.length ? <PairedBar data={[...d.charts.examPerformance].reverse()} x="exam" a={{ key: "average", name: "Average %" }} b={{ key: "passRate", name: "Pass rate %" }} fmt={(v) => `${v}%`} /> : <Empty title="No approved results yet" />}
        </ChartBox>
      </div>
      <Card className="mt-6">
        <CardHeader title="Upcoming fee deadlines" description="Unpaid / partially paid invoices due in the next 14 days" actions={<Button size="sm" variant="outline" href="/dashboard/fees?status=UNPAID">All invoices</Button>} />
        {d.upcomingDues.length === 0 ? <Empty title="No dues in the next two weeks" /> : (
          <ul className="divide-y divide-slate-100">
            {d.upcomingDues.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div><p className="font-medium">{u.student} <span className="text-slate-400">· {u.admissionNo}</span></p><p className="text-xs text-slate-500">{u.invoiceNo} · due {fmtDate(u.dueDate)}</p></div>
                <span className="font-semibold tabular-nums">{inr(u.balance)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function TeacherView({ t }: { t: Teacher }) {
  if (!t.teacher) return <Alert tone="warning">No teacher profile is linked to your account.</Alert>;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Today's timetable" />
        {t.timetable.length === 0 ? <Empty title="No classes scheduled today" /> : (
          <ul className="divide-y divide-slate-100">
            {t.timetable.map((p) => (
              <li key={p.period} className="flex items-center gap-4 px-5 py-3 text-sm">
                <span className="w-24 font-mono text-slate-500">{p.startTime}–{p.endTime}</span>
                <span className="font-medium">{p.subject}</span>
                <span className="text-slate-500">{p.section}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Attendance" description="Your class sections" />
        <ul className="divide-y divide-slate-100">
          {t.classSections.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">You are not a class teacher.</li>}
          {t.classSections.map((s) => (
            <li key={s.id} className="flex items-center justify-between px-5 py-3 text-sm">
              <span className="font-medium">{s.name}</span>
              {s.attendanceMarked ? <Badge tone="green">Marked</Badge> : <Button size="sm" href={`/dashboard/attendance?section=${s.id}`}>Mark now</Button>}
            </li>
          ))}
        </ul>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Marks entry pending" />
        {t.pendingMarks.length === 0 ? <Empty title="Nothing pending" /> : (
          <ul className="divide-y divide-slate-100">
            {t.pendingMarks.map((m) => (
              <li key={m.examSubjectId + m.sectionId} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span><span className="font-medium">{m.exam}</span> · {m.subject} · {m.section}</span>
                <Button size="sm" variant="outline" href={`/dashboard/exams/marks?es=${m.examSubjectId}&section=${m.sectionId}`}><ClipboardList className="size-4" /> Enter marks</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Homework due" actions={<Button size="sm" href="/dashboard/homework">Assign</Button>} />
        <ul className="divide-y divide-slate-100">
          {t.homework.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No upcoming deadlines.</li>}
          {t.homework.map((h) => <li key={h.id} className="px-5 py-3 text-sm"><p className="font-medium">{h.title}</p><p className="text-xs text-slate-500">Due {fmtDate(h.dueDate)} · {h._count.submissions} submissions</p></li>)}
        </ul>
      </Card>
      <Card className="lg:col-span-3">
        <CardHeader title="My subjects" />
        <div className="flex flex-wrap gap-2 p-5">{t.assignments.map((a) => <Badge key={a.sectionId + a.subject} tone="blue">{a.subject} · {a.section}</Badge>)}</div>
      </Card>
    </div>
  );
}

function Inner() {
  const me = useMe();
  const sp = useSearchParams();
  const { data, error, mutate } = useApi<{ admin?: Admin; teacher?: Teacher }>("/api/dashboard");
  return (
    <>
      <PageHeader title={`Welcome, ${me.name.split(" ")[0]}`} description={me.school?.name} />
      {sp.get("denied") && <Alert tone="warning" className="mb-4">You don&apos;t have access to that page.</Alert>}
      {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : (
        <div className="space-y-8">
          {data.teacher && <TeacherView t={data.teacher} />}
          {data.admin && <AdminView d={data.admin} />}
          {!data.admin && !data.teacher && (
            <Card className="p-6">
              <div className="flex items-center gap-3"><School className="size-6 text-brand-600" /><p>Use the menu to get started.</p></div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}

export default function DashboardHome() {
  return <Suspense><Inner /></Suspense>;
}
void AlertTriangle; void CalendarOff;
