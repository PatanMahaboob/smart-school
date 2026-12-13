"use client";
import { useEffect, useState } from "react";
import { useApi, put } from "@/lib/api";
import { Alert, Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, useAction } from "@/components/ui";
import { SectionSelect, useStructure } from "@/components/app/SectionSelect";
import { useCan } from "@/components/app/AppShell";

type TT = {
  section: { id: string; name: string; class: { name: string; subjects: { subjectId: string; subject: { name: string } }[] } };
  rows: { id: string; dayOfWeek: number; period: number; startTime: string; endTime: string; subjectId: string; teacher: { staff: { name: string } } | null }[];
};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DEFAULT_TIMES = ["08:30", "09:15", "10:00", "11:00", "11:45", "12:30", "14:00", "14:45"];
const addMin = (t: string, m: number) => { const [h, mm] = t.split(":").map(Number); const x = h * 60 + mm + m; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };

export default function TimetablePage() {
  const can = useCan();
  const { data: s } = useStructure();
  const [sectionId, setSectionId] = useState("");
  useEffect(() => { if (!sectionId && s?.classes[0]?.sections[0]) setSectionId(s.classes[0].sections[0].id); }, [s, sectionId]);
  const { data, error, mutate } = useApi<TT>(sectionId ? `/api/timetable/${sectionId}` : null);
  const [slot, setSlot] = useState<{ day: number; period: number; subjectId: string; startTime: string; endTime: string } | null>(null);
  const save = useAction(() => put(`/api/timetable/${sectionId}`, { dayOfWeek: slot!.day, period: slot!.period, startTime: slot!.startTime, endTime: slot!.endTime, subjectId: slot!.subjectId || null }), { success: "Timetable updated", onDone: () => { setSlot(null); mutate(); } });
  const edit = can("academics.manage");
  const periods = Math.max(8, ...(data?.rows.map((r) => r.period) ?? [0]));
  const subj = (id: string) => data?.section.class.subjects.find((x) => x.subjectId === id)?.subject.name ?? "—";
  return (
    <>
      <PageHeader title="Timetable" description="Weekly period schedule per section. Teacher clashes are blocked automatically." actions={<SectionSelect value={sectionId} onChange={setSectionId} className="w-56" />} />
      {error ? <ErrorState error={error} retry={() => mutate()} /> : !sectionId ? <Empty title="Select a section" /> : !data ? <Loading /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead><tr><th className="w-20 bg-slate-50 p-2 text-left text-xs text-slate-500">Period</th>{DAYS.map((d) => <th key={d} className="bg-slate-50 p-2 text-left text-xs font-semibold text-slate-600">{d}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: periods }, (_, i) => i + 1).map((p) => (
                <tr key={p} className="border-t border-slate-100">
                  <td className="p-2 align-top text-xs text-slate-500">P{p}<div>{data.rows.find((r) => r.period === p)?.startTime ?? DEFAULT_TIMES[p - 1] ?? ""}</div></td>
                  {DAYS.map((_, di) => {
                    const r = data.rows.find((x) => x.dayOfWeek === di + 1 && x.period === p);
                    const cell = r ? (<><p className="font-medium text-slate-800">{subj(r.subjectId)}</p><p className="text-xs text-slate-500">{r.teacher?.staff.name ?? "No teacher"}</p><p className="text-[11px] text-slate-400">{r.startTime}–{r.endTime}</p></>) : <span className="text-xs text-slate-300">{edit ? "+ add" : "—"}</span>;
                    return (
                      <td key={di} className="p-1 align-top">
                        {edit ? (
                          <button className="h-full min-h-14 w-full rounded-md p-2 text-left hover:bg-brand-50" onClick={() => { const st = r?.startTime ?? DEFAULT_TIMES[p - 1] ?? "08:30"; setSlot({ day: di + 1, period: p, subjectId: r?.subjectId ?? "", startTime: st, endTime: r?.endTime ?? addMin(st, 40) }); }}>{cell}</button>
                        ) : <div className="min-h-14 p-2">{cell}</div>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Modal open={!!slot} onClose={() => setSlot(null)} title={slot ? `${DAYS[slot.day - 1]} · Period ${slot.period}` : ""} footer={<><Button variant="ghost" onClick={() => setSlot(null)}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>{slot?.subjectId ? "Save" : "Clear slot"}</Button></>}>
        {slot && <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Subject" className="sm:col-span-3"><Select value={slot.subjectId} onChange={(e) => setSlot({ ...slot, subjectId: e.target.value })}><option value="">— Free period —</option>{data?.section.class.subjects.map((x) => <option key={x.subjectId} value={x.subjectId}>{x.subject.name}</option>)}</Select></Field>
          <Field label="Start"><Input type="time" value={slot.startTime} onChange={(e) => setSlot({ ...slot, startTime: e.target.value })} /></Field>
          <Field label="End"><Input type="time" value={slot.endTime} onChange={(e) => setSlot({ ...slot, endTime: e.target.value })} /></Field>
        </div>}
        <Alert tone="info" className="mt-4">The teacher is taken from the section&apos;s subject assignment (Classes &amp; subjects).</Alert>
      </Modal>
    </>
  );
}
