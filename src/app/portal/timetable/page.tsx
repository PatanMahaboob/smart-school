"use client";
import { Card, Empty, ErrorState, Loading, PageHeader } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useOverview } from "@/components/app/usePortal";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function Inner() {
  const { data: o, error } = useOverview();
  if (error) return <ErrorState error={error} />;
  if (!o) return <Loading />;
  const periods = [...new Set(o.timetable.map((t) => t.period))].sort((a, b) => a - b);
  const today = new Date().getDay();
  return (
    <>
      <PageHeader title="Timetable" description={o.student.className ?? undefined} />
      {periods.length === 0 ? <Card><Empty title="Timetable not published yet" /></Card> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr><th className="bg-slate-50 p-2 text-left text-xs text-slate-500">Period</th>{DAYS.map((d, i) => <th key={d} className={`p-2 text-left text-xs font-semibold ${today === i + 1 ? "bg-brand-50 text-brand-700" : "bg-slate-50 text-slate-600"}`}>{d}</th>)}</tr></thead>
            <tbody>{periods.map((p) => (
              <tr key={p} className="border-t border-slate-100">
                <td className="p-2 text-xs text-slate-500">P{p}<div>{o.timetable.find((t) => t.period === p)?.startTime}</div></td>
                {DAYS.map((_, i) => { const t = o.timetable.find((x) => x.dayOfWeek === i + 1 && x.period === p); return <td key={i} className={`p-2 ${today === i + 1 ? "bg-brand-50/40" : ""}`}>{t ? <><p className="font-medium">{t.subjectName}</p><p className="text-[11px] text-slate-400">{t.startTime}–{t.endTime}</p></> : <span className="text-slate-300">—</span>}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </Card>
      )}
    </>
  );
}
export default function Page() { return <PortalGate><Inner /></PortalGate>; }
