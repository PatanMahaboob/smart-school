"use client";
import Link from "next/link";
import { BookOpen, CalendarCheck, ClipboardList, Megaphone, Wallet } from "lucide-react";
import { fmtDate, inr, titleCase } from "@/lib/format";
import { Alert, Badge, Button, Card, CardHeader, Empty, ErrorState, Loading, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useOverview } from "@/components/app/usePortal";
import { useCan } from "@/components/app/AppShell";

function Inner() {
  const can = useCan();
  const { data: o, error, mutate } = useOverview();
  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!o) return <Loading />;
  const parent = can("portal.parent");
  return (
    <>
      <PageHeader title={o.student.name} description={`${o.student.className ?? ""} · Roll ${o.student.rollNo ?? "—"} · ${o.student.admissionNo}`} />
      {parent && o.fees.nextDue && (
        <Alert tone={new Date(o.fees.nextDue.dueDate) < new Date() ? "error" : "warning"} className="mb-4" title={`${o.fees.nextDue.title}: ${inr(o.fees.nextDue.balance)} ${new Date(o.fees.nextDue.dueDate) < new Date() ? "overdue" : "due"} ${fmtDate(o.fees.nextDue.dueDate)}`}>
          <Link href={`/portal/fees?invoice=${o.fees.nextDue.id}`} className="font-medium underline">View and pay</Link>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Attendance" value={`${o.attendance.percentage}%`} sub={`${o.attendance.absent} absent · ${o.attendance.late} late this year`} icon={CalendarCheck} tone="green" />
        {parent && <Stat label="Fees outstanding" value={inr(o.fees.outstandingTotal)} sub={o.fees.nextDue ? `next due ${fmtDate(o.fees.nextDue.dueDate)}` : "All paid"} icon={Wallet} tone={o.fees.outstandingTotal ? "red" : "green"} />}
        <Stat label="Homework" value={o.homework.filter((h) => new Date(h.dueDate) >= new Date(new Date().toDateString())).length} sub="pending this week" icon={BookOpen} tone="purple" />
        <Stat label="Latest result" value={o.results[0] ? `${Number(o.results[0].percentage)}%` : "—"} sub={o.results[0] ? `${o.results[0].examination.name} · ${o.results[0].grade}` : "No published results"} icon={ClipboardList} tone="amber" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={<span className="flex items-center gap-2"><Megaphone className="size-4" /> Announcements</span>} actions={<Button size="sm" variant="ghost" href="/portal/announcements">All</Button>} />
          {o.announcements.length === 0 ? <Empty title="No announcements" /> : (
            <ul className="divide-y divide-slate-100">{o.announcements.slice(0, 5).map((a) => (
              <li key={a.id} className="px-5 py-3">
                <div className="flex items-center gap-2"><Badge tone={a.type === "HOLIDAY" ? "purple" : "blue"}>{titleCase(a.type)}</Badge><span className="font-medium">{a.title}</span></div>
                {a.eventDate && <p className="mt-1 text-sm font-medium text-slate-700">{fmtDate(a.eventDate)}{a.eventEndDate && ` – ${fmtDate(a.eventEndDate)}`}</p>}
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">{a.body}</p>
              </li>
            ))}</ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Last 30 days" actions={<Button size="sm" variant="ghost" href="/portal/attendance">Details</Button>} />
          <div className="flex flex-wrap gap-1.5 px-5 pb-5">
            {o.recentAttendance.length === 0 ? <p className="text-sm text-slate-500">No records yet.</p> : [...o.recentAttendance].reverse().map((r) => (
              <span key={r.date} title={`${fmtDate(r.date)}: ${titleCase(r.status)}`} className={`grid size-8 place-items-center rounded text-[11px] font-semibold text-white ${r.status === "PRESENT" ? "bg-emerald-600" : r.status === "ABSENT" ? "bg-red-600" : r.status === "LATE" ? "bg-amber-500" : "bg-violet-600"}`}>
                {new Date(r.date).getUTCDate()}<span className="sr-only"> {r.status}</span>
              </span>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="Homework" actions={<Button size="sm" variant="ghost" href="/portal/homework">All</Button>} />
          {o.homework.length === 0 ? <Empty title="No recent homework" /> : <ul className="divide-y divide-slate-100">{o.homework.slice(0, 5).map((h) => <li key={h.id} className="px-5 py-2.5 text-sm"><p className="font-medium">{h.title}</p><p className="text-xs text-slate-500">{h.subjectName} · due {fmtDate(h.dueDate)}</p></li>)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Upcoming exams" />
          {o.upcomingExams.length === 0 ? <Empty title="None scheduled" /> : <ul className="divide-y divide-slate-100">{o.upcomingExams.map((e) => <li key={e.id} className="px-5 py-2.5 text-sm"><p className="font-medium">{e.name}</p><p className="text-xs text-slate-500">{fmtDate(e.startDate)} – {fmtDate(e.endDate)}</p></li>)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Results" actions={<Button size="sm" variant="ghost" href="/portal/results">All</Button>} />
          {o.results.length === 0 ? <Empty title="No published results" /> : <ul className="divide-y divide-slate-100">{o.results.slice(0, 4).map((r) => <li key={r.id} className="flex items-center justify-between px-5 py-2.5 text-sm"><span>{r.examination.name}</span><span className="flex items-center gap-2 tabular-nums">{Number(r.percentage)}% <StatusBadge status={r.result} /></span></li>)}</ul>}
        </Card>
      </div>
    </>
  );
}
export default function PortalHome() { return <PortalGate><Inner /></PortalGate>; }
