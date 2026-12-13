"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { fmtDate, titleCase } from "@/lib/format";
import { Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Table, useAction } from "@/components/ui";
import { ClassSelect, useStructure } from "@/components/app/SectionSelect";
import { useCan } from "@/components/app/AppShell";

type Exam = { id: string; name: string; type: string; className?: string; startDate: string; endDate: string; status: string; _count: { subjects: number; reportCards: number } };
const TYPES = ["UNIT_TEST", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "MIDTERM", "ANNUAL", "PRACTICAL"];

export default function ExamsPage() {
  const can = useCan();
  const [classId, setClassId] = useState("");
  const { data, error, mutate } = useApi<Exam[]>(`/api/exams${classId ? `?classId=${classId}` : ""}`);
  const { data: s } = useStructure();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ classId: "", name: "", type: "UNIT_TEST", startDate: "", endDate: "", subjects: [] as { subjectId: string; name: string; maxMarks: string; passMarks: string; include: boolean }[] });
  const pickClass = (id: string) => {
    const c = s?.classes.find((x) => x.id === id);
    setF({ ...f, classId: id, subjects: c?.subjects.map((cs) => ({ subjectId: cs.subjectId, name: cs.subject.name, maxMarks: "100", passMarks: "33", include: true })) ?? [] });
  };
  const create = useAction(() => post<{ id: string }>("/api/exams", {
    academicYearId: s!.year!.id, classId: f.classId, name: f.name, type: f.type, startDate: f.startDate, endDate: f.endDate,
    subjects: f.subjects.filter((x) => x.include).map((x) => ({ subjectId: x.subjectId, maxMarks: Number(x.maxMarks), passMarks: Number(x.passMarks) })),
  }), { success: "Examination created — marks entry is open", onDone: () => { setOpen(false); mutate(); } });
  return (
    <>
      <PageHeader title="Examinations" description="Marks entry → submission → approval → publication. Parents only see published results." actions={<>
        <ClassSelect value={classId} onChange={setClassId} className="w-44" />
        {can("exams.manage") && <Button onClick={() => setOpen(true)}><Plus className="size-4" /> New examination</Button>}
      </>} />
      <Card>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No examinations" /> : (
          <Table>
            <thead><tr><th>Examination</th><th>Class</th><th>Type</th><th>Dates</th><th>Subjects</th><th>Status</th></tr></thead>
            <tbody>{data.map((e) => (
              <tr key={e.id}>
                <td><Link href={`/dashboard/exams/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.name}</Link></td>
                <td>{e.className}</td><td>{titleCase(e.type)}</td>
                <td className="whitespace-nowrap">{fmtDate(e.startDate)} – {fmtDate(e.endDate)}</td>
                <td className="tabular-nums">{e._count.subjects}</td>
                <td><StatusBadge status={e.status} /></td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Modal size="lg" open={open} onClose={() => setOpen(false)} title="New examination" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.loading} disabled={!f.classId || !f.name || !f.startDate || !f.endDate || !f.subjects.some((x) => x.include)} onClick={() => create.run()}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Class" required><ClassSelect value={f.classId} onChange={pickClass} allowAll={false} /></Field>
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select></Field>
          <Field label="Name" required className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Unit Test 2" /></Field>
          <Field label="Start date" required><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field label="End date" required><Input type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
        </div>
        {f.subjects.length > 0 && (
          <Table className="mt-4">
            <thead><tr><th /><th>Subject</th><th>Max marks</th><th>Pass marks</th></tr></thead>
            <tbody>{f.subjects.map((x, i) => {
              const upd = (p: Partial<typeof x>) => setF({ ...f, subjects: f.subjects.map((y, j) => (j === i ? { ...y, ...p } : y)) });
              return (
                <tr key={x.subjectId}>
                  <td><input type="checkbox" checked={x.include} onChange={(e) => upd({ include: e.target.checked })} aria-label={`Include ${x.name}`} /></td>
                  <td>{x.name}</td>
                  <td><Input type="number" className="h-8 w-24" value={x.maxMarks} onChange={(e) => upd({ maxMarks: e.target.value })} aria-label="Max marks" /></td>
                  <td><Input type="number" className="h-8 w-24" value={x.passMarks} onChange={(e) => upd({ passMarks: e.target.value })} aria-label="Pass marks" /></td>
                </tr>
              );
            })}</tbody>
          </Table>
        )}
      </Modal>
    </>
  );
}
