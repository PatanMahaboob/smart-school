"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApi, post, qs } from "@/lib/api";
import { Alert, Button, Card, CardHeader, Empty, ErrorState, Input, Loading, PageHeader, StatusBadge, Table, useAction } from "@/components/ui";

type Sheet = { exam: { id: string; name: string; status: string }; subject?: string; maxMarks: string; passMarks: string; locked: boolean; students: { id: string; firstName: string; lastName: string; admissionNo: string; rollNo: number; marksObtained: string | null; isAbsent: boolean; status: string | null; remark: string | null }[] };
type Row = { marks: string; absent: boolean; remark: string };

function Inner() {
  const sp = useSearchParams();
  const es = sp.get("es"), section = sp.get("section");
  const { data, error, mutate } = useApi<Sheet>(es && section ? `/api/marks${qs({ examSubjectId: es, sectionId: section })}` : null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  useEffect(() => { if (data) setRows(Object.fromEntries(data.students.map((s) => [s.id, { marks: s.marksObtained === null ? "" : String(Number(s.marksObtained)), absent: s.isAbsent, remark: s.remark ?? "" }]))); }, [data]);
  const max = Number(data?.maxMarks ?? 0), pass = Number(data?.passMarks ?? 0);
  const invalid = Object.values(rows).some((r) => !r.absent && r.marks !== "" && (isNaN(Number(r.marks)) || Number(r.marks) < 0 || Number(r.marks) > max));
  const incomplete = Object.values(rows).some((r) => !r.absent && r.marks === "");
  const save = useAction((submit: boolean) => post<{ saved: number }>("/api/marks", {
    examSubjectId: es, sectionId: section, submit,
    entries: Object.entries(rows).map(([studentId, r]) => ({ studentId, isAbsent: r.absent, marksObtained: r.absent || r.marks === "" ? null : Number(r.marks), remark: r.remark || undefined })),
  }), { success: (r) => `Saved ${r.saved} entries`, onDone: () => mutate() });
  if (!es || !section) return <Empty title="Choose a subject and section from an examination" />;
  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!data) return <Loading />;
  const submittedAll = data.students.length > 0 && data.students.every((s) => s.status === "SUBMITTED" || s.status === "APPROVED");
  return (
    <>
      <PageHeader title={`${data.subject} marks`} description={`${data.exam.name} · max ${max}, pass ${pass}`} actions={<Button variant="outline" href={`/dashboard/exams/${data.exam.id}`}>Back to examination</Button>} />
      {data.locked && <Alert tone="info" className="mb-4">Results are approved; marks are locked. An administrator can reopen marks entry if a correction is needed.</Alert>}
      {submittedAll && !data.locked && <Alert tone="success" className="mb-4">Submitted for approval. Further changes require an administrator.</Alert>}
      <Card>
        <CardHeader title="Students" description="Save a draft any time; submit when every student has marks or is marked absent." />
        {data.students.length === 0 ? <Empty title="No students in this section" /> : (
          <Table>
            <thead><tr><th>Roll</th><th>Student</th><th>Marks / {max}</th><th>Absent</th><th>Remark</th><th>Status</th></tr></thead>
            <tbody>{data.students.map((s) => {
              const r = rows[s.id] ?? { marks: "", absent: false, remark: "" };
              const bad = !r.absent && r.marks !== "" && (Number(r.marks) < 0 || Number(r.marks) > max || isNaN(Number(r.marks)));
              const set = (p: Partial<Row>) => setRows({ ...rows, [s.id]: { ...r, ...p } });
              return (
                <tr key={s.id}>
                  <td className="tabular-nums">{s.rollNo}</td>
                  <td className="font-medium">{s.firstName} {s.lastName}</td>
                  <td><Input type="number" step="0.5" min={0} max={max} disabled={data.locked || r.absent} value={r.marks} aria-invalid={bad} onChange={(e) => set({ marks: e.target.value })} className={`h-8 w-24 ${!bad && r.marks !== "" && Number(r.marks) < pass ? "text-red-700" : ""}`} aria-label={`Marks for ${s.firstName}`} /></td>
                  <td><input type="checkbox" disabled={data.locked} checked={r.absent} onChange={(e) => set({ absent: e.target.checked, marks: e.target.checked ? "" : r.marks })} aria-label={`${s.firstName} absent`} /></td>
                  <td><Input disabled={data.locked} value={r.remark} onChange={(e) => set({ remark: e.target.value })} className="h-8 max-w-48 text-xs" aria-label="Remark" /></td>
                  <td>{s.status ? <StatusBadge status={s.status} /> : <span className="text-xs text-slate-400">Not saved</span>}</td>
                </tr>
              );
            })}</tbody>
          </Table>
        )}
        {!data.locked && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 p-4">
            {invalid && <span className="mr-auto text-sm text-red-600">Marks must be between 0 and {max}.</span>}
            <Button variant="outline" disabled={invalid} loading={save.loading} onClick={() => save.run(false)}>Save draft</Button>
            <Button disabled={invalid || incomplete} loading={save.loading} onClick={() => confirm("Submit marks for approval? You won't be able to edit them afterwards.") && save.run(true)}>Submit for approval</Button>
          </div>
        )}
      </Card>
    </>
  );
}
export default function MarksPage() { return <Suspense><Inner /></Suspense>; }
