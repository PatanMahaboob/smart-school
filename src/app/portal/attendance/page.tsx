"use client";
import { useState } from "react";
import { useApi, qs } from "@/lib/api";
import { fmtDate, titleCase } from "@/lib/format";
import { Card, CardHeader, Empty, ErrorState, Input, Loading, PageHeader, StatusBadge, Table } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useChild } from "@/components/app/ChildContext";

type H = { summary: { present: number; absent: number; late: number; leave: number; total: number; percentage: number }; history: { date: string; status: string; remark: string | null }[] };
const DOT: Record<string, string> = { PRESENT: "bg-emerald-600", ABSENT: "bg-red-600", LATE: "bg-amber-500", LEAVE: "bg-violet-600" };

function Inner() {
  const { child } = useChild();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const from = `${month}-01`;
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const { data, error } = useApi<H>(`/api/attendance/student/${child!.id}${qs({ from, to: end })}`);
  const { data: year } = useApi<H>(`/api/attendance/student/${child!.id}`);
  const days = Number(end.slice(8, 10));
  const firstDow = new Date(`${from}T00:00:00Z`).getUTCDay();
  return (
    <>
      <PageHeader title="Attendance" description={year ? `This academic year: ${year.summary.percentage}% (${year.summary.present + year.summary.late} of ${year.summary.total} days)` : undefined} actions={<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" aria-label="Month" />} />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <div className="mb-3 flex flex-wrap gap-4 text-sm">{(["PRESENT", "ABSENT", "LATE", "LEAVE"] as const).map((s) => <span key={s} className="flex items-center gap-1.5"><span className={`size-3 rounded-sm ${DOT[s]}`} /> {titleCase(s)}: <b>{data.summary[s.toLowerCase() as "present"]}</b></span>)}</div>
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="py-1 font-medium text-slate-500">{d}</div>)}
              {Array.from({ length: firstDow }, (_, i) => <div key={`b${i}`} />)}
              {Array.from({ length: days }, (_, i) => {
                const iso = `${month}-${String(i + 1).padStart(2, "0")}`;
                const r = data.history.find((h) => h.date.slice(0, 10) === iso);
                return <div key={iso} title={r ? `${titleCase(r.status)}${r.remark ? ` — ${r.remark}` : ""}` : "No record"} className={`grid aspect-square place-items-center rounded-md font-semibold ${r ? `${DOT[r.status]} text-white` : "bg-slate-50 text-slate-400"}`}>{i + 1}<span className="sr-only">{r ? r.status : "no record"}</span></div>;
              })}
            </div>
          </Card>
          <Card>
            <CardHeader title="Absences & late arrivals" />
            {data.history.filter((h) => h.status !== "PRESENT").length === 0 ? <Empty title="None this month" /> : (
              <Table><tbody>{data.history.filter((h) => h.status !== "PRESENT").map((h) => <tr key={h.date}><td>{fmtDate(h.date, { weekday: "short", day: "numeric", month: "short" })}</td><td><StatusBadge status={h.status} /></td><td className="text-xs">{h.remark}</td></tr>)}</tbody></Table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
export default function Page() { return <PortalGate><Inner /></PortalGate>; }
