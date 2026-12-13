"use client";
import { useState } from "react";
import { Plus, Star, Users } from "lucide-react";
import { post, put, patch } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { Badge, Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Table, Tabs, useAction } from "@/components/ui";
import { useStructure, type Structure } from "@/components/app/SectionSelect";

type Cls = Structure["classes"][number];
type Sec = Cls["sections"][number];

function AssignModal({ cls, sec, s, onClose, onDone }: { cls: Cls; sec: Sec; s: Structure; onClose: () => void; onDone: () => void }) {
  const [ct, setCt] = useState(sec.classTeacherId ?? "");
  const [cap, setCap] = useState(String(sec.capacity));
  const [map, setMap] = useState<Record<string, string>>(Object.fromEntries(cls.subjects.map((cs) => [cs.subjectId, sec.assignments.find((a) => a.subjectId === cs.subjectId)?.teacherId ?? ""])));
  const save = useAction(async () => {
    await patch(`/api/academics/sections/${sec.id}`, { classTeacherId: ct || null, capacity: Number(cap) });
    for (const cs of cls.subjects) {
      const before = sec.assignments.find((a) => a.subjectId === cs.subjectId)?.teacherId ?? "";
      if (before !== map[cs.subjectId]) await post("/api/academics/assignments", { sectionId: sec.id, subjectId: cs.subjectId, teacherId: map[cs.subjectId] || null });
    }
  }, { success: "Section updated", onDone });
  return (
    <Modal open onClose={onClose} title={`${cls.name} - ${sec.name}`} size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Class teacher" hint="Marks daily attendance for this section"><Select value={ct} onChange={(e) => setCt(e.target.value)}><option value="">— None —</option>{s.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Capacity"><Input type="number" min={1} max={100} value={cap} onChange={(e) => setCap(e.target.value)} /></Field>
      </div>
      <h3 className="mt-6 mb-2 text-sm font-semibold">Subject teachers</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {cls.subjects.map((cs) => (
          <Field key={cs.subjectId} label={cs.subject.name}>
            <Select value={map[cs.subjectId]} onChange={(e) => setMap({ ...map, [cs.subjectId]: e.target.value })}><option value="">— Unassigned —</option>{s.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </Field>
        ))}
      </div>
    </Modal>
  );
}

function ClassesTab({ s, reload }: { s: Structure; reload: () => void }) {
  const [assign, setAssign] = useState<{ cls: Cls; sec: Sec } | null>(null);
  const [subjFor, setSubjFor] = useState<Cls | null>(null);
  const [subjSel, setSubjSel] = useState<string[]>([]);
  const [newCls, setNewCls] = useState(false);
  const [nc, setNc] = useState({ name: "", numericLevel: "1", sections: "A", subjectIds: [] as string[] });
  const saveSubj = useAction(() => put(`/api/academics/classes/${subjFor!.id}/subjects`, { subjectIds: subjSel }), { success: "Subjects updated", onDone: () => { setSubjFor(null); reload(); } });
  const addSec = useAction((c: Cls) => {
    const next = String.fromCharCode(Math.max(64, ...c.sections.map((x) => x.name.charCodeAt(0))) + 1);
    return post(`/api/academics/classes/${c.id}/sections`, { name: next, capacity: 40 });
  }, { success: "Section added", onDone: reload });
  const createCls = useAction(() => post("/api/academics/classes", { academicYearId: s.year!.id, name: nc.name, numericLevel: Number(nc.numericLevel), sections: nc.sections.split(",").map((x) => x.trim()).filter(Boolean), subjectIds: nc.subjectIds }), { success: "Class created", onDone: () => { setNewCls(false); reload(); } });
  const SubjPick = ({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) => (
    <div className="grid grid-cols-2 gap-2">{s.subjects.map((x) => <label key={x.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.includes(x.id)} onChange={(e) => onChange(e.target.checked ? [...value, x.id] : value.filter((v) => v !== x.id))} /> {x.name} <span className="text-xs text-slate-400">{x.code}</span></label>)}</div>
  );
  if (!s.year) return <Empty title="No current academic year" description="Create one in the Academic years tab." />;
  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={() => setNewCls(true)}><Plus className="size-4" /> Add class</Button></div>
      <div className="space-y-4">
        {s.classes.map((c) => (
          <Card key={c.id}>
            <CardHeader title={c.name} description={<span className="flex flex-wrap gap-1">{c.subjects.map((cs) => <Badge key={cs.subjectId}>{cs.subject.name}</Badge>)}</span>} actions={<>
              <Button size="sm" variant="outline" onClick={() => { setSubjFor(c); setSubjSel(c.subjects.map((x) => x.subjectId)); }}>Subjects</Button>
              <Button size="sm" variant="outline" loading={addSec.loading} onClick={() => addSec.run(c)}><Plus className="size-4" /> Section</Button>
            </>} />
            <Table>
              <thead><tr><th>Section</th><th>Students</th><th>Class teacher</th><th>Subject teachers</th><th /></tr></thead>
              <tbody>{c.sections.map((sec) => (
                <tr key={sec.id}>
                  <td className="font-medium">{sec.name}</td>
                  <td className="tabular-nums">{sec._count.enrollments} / {sec.capacity}</td>
                  <td>{sec.classTeacher?.staff.name ?? <span className="text-amber-700">Not assigned</span>}</td>
                  <td className="text-xs text-slate-500">{sec.assignments.length} of {c.subjects.length} assigned</td>
                  <td><Button size="sm" variant="ghost" onClick={() => setAssign({ cls: c, sec })}><Users className="size-4" /> Assign</Button></td>
                </tr>
              ))}</tbody>
            </Table>
          </Card>
        ))}
      </div>
      {assign && <AssignModal {...assign} s={s} onClose={() => setAssign(null)} onDone={() => { setAssign(null); reload(); }} />}
      <Modal open={!!subjFor} onClose={() => setSubjFor(null)} title={`Subjects — ${subjFor?.name ?? ""}`} footer={<><Button variant="ghost" onClick={() => setSubjFor(null)}>Cancel</Button><Button loading={saveSubj.loading} onClick={() => saveSubj.run()}>Save</Button></>}>
        <SubjPick value={subjSel} onChange={setSubjSel} />
      </Modal>
      <Modal open={newCls} onClose={() => setNewCls(false)} title={`New class (${s.year.name})`} footer={<><Button variant="ghost" onClick={() => setNewCls(false)}>Cancel</Button><Button loading={createCls.loading} disabled={!nc.name} onClick={() => createCls.run()}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" required><Input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} placeholder="Class 11" /></Field>
          <Field label="Level" hint="Sort order; LKG = -1"><Input type="number" value={nc.numericLevel} onChange={(e) => setNc({ ...nc, numericLevel: e.target.value })} /></Field>
          <Field label="Sections" hint="Comma separated"><Input value={nc.sections} onChange={(e) => setNc({ ...nc, sections: e.target.value })} /></Field>
        </div>
        <p className="label mt-4">Subjects</p>
        <SubjPick value={nc.subjectIds} onChange={(v) => setNc({ ...nc, subjectIds: v })} />
      </Modal>
    </>
  );
}

function YearsTab({ s, reload }: { s: Structure; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", startDate: "", endDate: "", isCurrent: false, copyFromYearId: s.year?.id ?? "" });
  const create = useAction(() => post("/api/academics/years", { ...f, copyFromYearId: f.copyFromYearId || undefined }), { success: "Academic year created", onDone: () => { setOpen(false); reload(); } });
  const cur = useAction((id: string) => post(`/api/academics/years/${id}/current`), { success: "Current year changed", onDone: reload });
  return (
    <Card>
      <CardHeader title="Academic years" actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" /> New year</Button>} />
      <Table><thead><tr><th>Year</th><th>Start</th><th>End</th><th /></tr></thead>
        <tbody>{s.years.map((y) => (
          <tr key={y.id}><td className="font-medium">{y.name} {y.isCurrent && <Badge tone="green">Current</Badge>}</td><td>{fmtDate(y.startDate)}</td><td>{fmtDate(y.endDate)}</td>
            <td>{!y.isCurrent && <Button size="sm" variant="ghost" onClick={() => confirm(`Make ${y.name} the current academic year? Attendance, fees and portals switch to it.`) && cur.run(y.id)}><Star className="size-4" /> Make current</Button>}</td></tr>
        ))}</tbody>
      </Table>
      <Modal open={open} onClose={() => setOpen(false)} title="New academic year" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.loading} onClick={() => create.run()}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" hint="e.g. 2028-29"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Start"><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field label="End"><Input type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
          <Field label="Copy classes & sections from" className="sm:col-span-2"><Select value={f.copyFromYearId} onChange={(e) => setF({ ...f, copyFromYearId: e.target.value })}><option value="">Don&apos;t copy</option>{s.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.isCurrent} onChange={(e) => setF({ ...f, isCurrent: e.target.checked })} /> Make current</label>
        </div>
      </Modal>
    </Card>
  );
}

function SubjectsTab({ s, reload }: { s: Structure; reload: () => void }) {
  const [f, setF] = useState({ name: "", code: "" });
  const add = useAction(() => post("/api/academics/subjects", f), { success: "Subject added", onDone: () => { setF({ name: "", code: "" }); reload(); } });
  return (
    <Card>
      <CardHeader title="Subjects" />
      <form className="flex flex-wrap gap-3 border-b border-slate-100 px-5 pb-4" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
        <Input placeholder="Subject name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="max-w-xs" aria-label="Subject name" />
        <Input placeholder="Code (e.g. CS)" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} className="max-w-32" aria-label="Code" />
        <Button type="submit" loading={add.loading} disabled={!f.name || !f.code}>Add subject</Button>
      </form>
      <Table><thead><tr><th>Name</th><th>Code</th></tr></thead><tbody>{s.subjects.map((x) => <tr key={x.id}><td>{x.name}</td><td className="font-mono">{x.code}</td></tr>)}</tbody></Table>
    </Card>
  );
}

export default function AcademicsPage() {
  const [tab, setTab] = useState<"classes" | "years" | "subjects">("classes");
  const { data, error, mutate } = useStructure();
  return (
    <>
      <PageHeader title="Classes & subjects" description={data?.year ? `Academic year ${data.year.name}` : undefined} />
      <Tabs tabs={[{ value: "classes", label: "Classes & sections" }, { value: "years", label: "Academic years" }, { value: "subjects", label: "Subjects" }]} value={tab} onChange={setTab} />
      {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : tab === "classes" ? <ClassesTab s={data} reload={() => mutate()} /> : tab === "years" ? <YearsTab s={data} reload={() => mutate()} /> : <SubjectsTab s={data} reload={() => mutate()} />}
    </>
  );
}
