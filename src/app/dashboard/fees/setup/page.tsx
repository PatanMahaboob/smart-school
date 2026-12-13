"use client";
import { useState } from "react";
import { FilePlus2, Pencil, Plus, Trash2 } from "lucide-react";
import { useApi, post, put } from "@/lib/api";
import { fmtDate, inr, titleCase } from "@/lib/format";
import { Alert, Badge, Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Table, Tabs, useAction } from "@/components/ui";
import { ClassSelect, useStructure } from "@/components/app/SectionSelect";

type Cat = { id: string; name: string; type: string; description: string | null };
type Struct = { id: string; name: string; academicYearId: string; classId: string; class: { name: string }; dueDate: string; lateFeeAmount: string; allowPartial: boolean; total: number; items: { categoryId: string; amount: string; category: Cat }[]; _count: { invoices: number } };
type Disc = { id: string; kind: string; percent: string | null; amount: string | null; reason: string; categoryId: string | null; createdAt: string; student: { firstName: string; lastName: string; admissionNo: string } };
const TYPES = ["ADMISSION", "TUITION", "TERM", "EXAMINATION", "TRANSPORT", "LIBRARY", "LABORATORY", "SPORTS", "MISCELLANEOUS"];

function Categories() {
  const { data, error, mutate } = useApi<Cat[]>("/api/fees/categories");
  const [f, setF] = useState({ name: "", type: "TUITION" });
  const add = useAction(() => post("/api/fees/categories", f), { success: "Category added", onDone: () => { setF({ name: "", type: "TUITION" }); mutate(); } });
  return (
    <Card>
      <CardHeader title="Fee categories" />
      <form className="flex flex-wrap gap-3 border-b border-slate-100 px-5 pb-4" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
        <Input placeholder="Category name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="max-w-xs" aria-label="Name" />
        <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className="max-w-44" aria-label="Type">{TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select>
        <Button type="submit" loading={add.loading} disabled={f.name.length < 2}>Add</Button>
      </form>
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : <Table><thead><tr><th>Name</th><th>Type</th></tr></thead><tbody>{data.map((c) => <tr key={c.id}><td>{c.name}</td><td><Badge>{titleCase(c.type)}</Badge></td></tr>)}</tbody></Table>}
    </Card>
  );
}

function Structures() {
  const { data: s } = useStructure();
  const { data, error, mutate } = useApi<Struct[]>(s?.year ? `/api/fees/structures?academicYearId=${s.year.id}` : null);
  const { data: cats } = useApi<Cat[]>("/api/fees/categories");
  const [edit, setEdit] = useState<Struct | "new" | null>(null);
  const [f, setF] = useState({ classId: "", name: "", dueDate: "", lateFeeAmount: "0", allowPartial: true, items: [] as { categoryId: string; amount: string }[] });
  const [gen, setGen] = useState<Struct | null>(null);
  const [notifyParents, setNotify] = useState(true);
  const open = (x: Struct | "new") => {
    setEdit(x);
    setF(x === "new" ? { classId: "", name: "", dueDate: "", lateFeeAmount: "0", allowPartial: true, items: [{ categoryId: cats?.[0]?.id ?? "", amount: "" }] } : { classId: x.classId, name: x.name, dueDate: x.dueDate.slice(0, 10), lateFeeAmount: String(Number(x.lateFeeAmount)), allowPartial: x.allowPartial, items: x.items.map((i) => ({ categoryId: i.categoryId, amount: String(Number(i.amount)) })) });
  };
  const save = useAction(() => {
    const body = { academicYearId: s!.year!.id, classId: f.classId, name: f.name, dueDate: f.dueDate, lateFeeAmount: Number(f.lateFeeAmount), allowPartial: f.allowPartial, items: f.items.filter((i) => i.categoryId && Number(i.amount) > 0).map((i) => ({ categoryId: i.categoryId, amount: Number(i.amount) })) };
    return edit === "new" ? post("/api/fees/structures", body) : put(`/api/fees/structures/${(edit as Struct).id}`, body);
  }, { success: "Fee structure saved", onDone: () => { setEdit(null); mutate(); } });
  const generate = useAction(() => post<{ created: number; skipped: number }>(`/api/fees/structures/${gen!.id}/generate`, { notifyParents }), { success: (r) => `${r.created} invoice(s) generated, ${r.skipped} already existed`, onDone: () => { setGen(null); mutate(); } });
  const total = f.items.reduce((a, i) => a + (Number(i.amount) || 0), 0);
  return (
    <Card>
      <CardHeader title={`Class-wise fee structures ${s?.year ? `(${s.year.name})` : ""}`} description="Each structure is one installment (e.g. Term 1) with its own due date. Generate invoices once it is final." actions={<Button size="sm" onClick={() => open("new")}><Plus className="size-4" /> New structure</Button>} />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No fee structures" /> : (
        <Table>
          <thead><tr><th>Class</th><th>Installment</th><th>Due</th><th className="text-right">Amount</th><th>Late fee</th><th>Invoices</th><th /></tr></thead>
          <tbody>{data.map((x) => (
            <tr key={x.id}>
              <td className="font-medium">{x.class.name}</td>
              <td>{x.name}<div className="text-xs text-slate-500">{x.items.map((i) => i.category.name).join(", ")}{!x.allowPartial && " · full payment only"}</div></td>
              <td>{fmtDate(x.dueDate)}</td>
              <td className="text-right tabular-nums">{inr(x.total)}</td>
              <td className="tabular-nums">{Number(x.lateFeeAmount) ? inr(x.lateFeeAmount) : "—"}</td>
              <td className="tabular-nums">{x._count.invoices}</td>
              <td className="whitespace-nowrap">
                {x._count.invoices === 0 && <Button size="sm" variant="ghost" onClick={() => open(x)}><Pencil className="size-4" /> Edit</Button>}
                <Button size="sm" variant="outline" onClick={() => setGen(x)}><FilePlus2 className="size-4" /> Generate</Button>
              </td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      <Modal size="lg" open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "New fee structure" : "Edit fee structure"} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.loading} disabled={!f.classId || !f.name || !f.dueDate || total <= 0} onClick={() => save.run()}>Save ({inr(total)})</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Class" required><ClassSelect value={f.classId} onChange={(v) => setF({ ...f, classId: v })} allowAll={false} /></Field>
          <Field label="Installment name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Term 1" /></Field>
          <Field label="Due date" required><Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
          <Field label="Late fee (after grace period)" hint="Applied once per invoice; 0 to disable"><Input type="number" value={f.lateFeeAmount} onChange={(e) => setF({ ...f, lateFeeAmount: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.allowPartial} onChange={(e) => setF({ ...f, allowPartial: e.target.checked })} /> Allow partial payments</label>
        </div>
        <p className="label mt-4">Components</p>
        <div className="space-y-2">
          {f.items.map((it, i) => (
            <div key={i} className="flex gap-2">
              <Select value={it.categoryId} onChange={(e) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, categoryId: e.target.value } : x)) })} aria-label="Category">{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              <Input type="number" placeholder="Amount" value={it.amount} onChange={(e) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)) })} className="w-40" aria-label="Amount" />
              <Button variant="ghost" onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== i) })} aria-label="Remove"><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setF({ ...f, items: [...f.items, { categoryId: cats?.[0]?.id ?? "", amount: "" }] })}><Plus className="size-4" /> Add component</Button>
        </div>
      </Modal>
      <Modal open={!!gen} onClose={() => setGen(null)} title={`Generate invoices — ${gen?.class.name} ${gen?.name}`} footer={<><Button variant="ghost" onClick={() => setGen(null)}>Cancel</Button><Button loading={generate.loading} onClick={() => generate.run()}>Generate</Button></>}>
        <p className="text-sm text-slate-600">Creates one invoice per active student in {gen?.class.name}, applying each student&apos;s scholarships and discounts. Students who already have this invoice are skipped, so it is safe to run again for late joiners.</p>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={notifyParents} onChange={(e) => setNotify(e.target.checked)} /> Notify parents (WhatsApp / email / in-app)</label>
      </Modal>
    </Card>
  );
}

function Discounts() {
  const { data: s } = useStructure();
  const { data, error, mutate } = useApi<Disc[]>("/api/fees/discounts");
  const { data: cats } = useApi<Cat[]>("/api/fees/categories");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const { data: found } = useApi<{ items: { id: string; name: string; admissionNo: string; className: string }[] }>(open && q.length >= 2 ? `/api/students?q=${encodeURIComponent(q)}&pageSize=8` : null);
  const [f, setF] = useState({ studentId: "", studentName: "", kind: "SCHOLARSHIP", mode: "percent", value: "", categoryId: "", reason: "" });
  const add = useAction(() => post("/api/fees/discounts", { studentId: f.studentId, academicYearId: s!.year!.id, categoryId: f.categoryId || null, kind: f.kind, percent: f.mode === "percent" ? Number(f.value) : null, amount: f.mode === "amount" ? Number(f.value) : null, reason: f.reason }), { success: "Discount saved — applies to invoices generated from now on", onDone: () => { setOpen(false); mutate(); } });
  return (
    <Card>
      <CardHeader title="Scholarships & discounts" description="Applied automatically when invoices are generated." actions={<Button size="sm" onClick={() => { setF({ studentId: "", studentName: "", kind: "SCHOLARSHIP", mode: "percent", value: "", categoryId: "", reason: "" }); setQ(""); setOpen(true); }}><Plus className="size-4" /> Add</Button>} />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No discounts" /> : (
        <Table><thead><tr><th>Student</th><th>Kind</th><th>Value</th><th>Applies to</th><th>Reason</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.id}><td className="font-medium">{d.student.firstName} {d.student.lastName}<div className="font-mono text-xs font-normal text-slate-400">{d.student.admissionNo}</div></td><td><Badge tone="purple">{titleCase(d.kind)}</Badge></td><td className="tabular-nums">{d.percent ? `${Number(d.percent)}%` : inr(d.amount)}</td><td>{cats?.find((c) => c.id === d.categoryId)?.name ?? "All components"}</td><td>{d.reason}</td></tr>)}</tbody>
        </Table>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Add scholarship / discount" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={add.loading} disabled={!f.studentId || !Number(f.value) || f.reason.length < 3 || (f.mode === "amount" && !f.categoryId)} onClick={() => add.run()}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Student" required className="sm:col-span-2">
            {f.studentId ? <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">{f.studentName}<Button size="sm" variant="ghost" onClick={() => setF({ ...f, studentId: "" })}>Change</Button></div> : (
              <div>
                <Input placeholder="Search by name or admission no" value={q} onChange={(e) => setQ(e.target.value)} />
                {found && <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200">{found.items.map((x) => <li key={x.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => setF({ ...f, studentId: x.id, studentName: `${x.name} (${x.className})` })}>{x.name} <span className="text-slate-400">{x.admissionNo} · {x.className}</span></button></li>)}</ul>}
              </div>
            )}
          </Field>
          <Field label="Kind"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="SCHOLARSHIP">Scholarship</option><option value="DISCOUNT">Discount</option><option value="CONCESSION">Concession</option></Select></Field>
          <Field label="Type"><Select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="percent">Percentage</option><option value="amount">Flat amount</option></Select></Field>
          <Field label={f.mode === "percent" ? "Percent" : "Amount (₹)"} required><Input type="number" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
          <Field label="Applies to" hint={f.mode === "amount" ? "Required for flat amounts" : undefined}><Select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">All components</option>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Reason" required className="sm:col-span-2"><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        </div>
        <Alert tone="info" className="mt-4">Existing invoices are not changed. Discounts apply to invoices generated after this point.</Alert>
      </Modal>
    </Card>
  );
}

export default function FeeSetup() {
  const [tab, setTab] = useState<"structures" | "categories" | "discounts">("structures");
  return (
    <>
      <PageHeader title="Fee setup" description="Reminder schedule (−7/−3/0/+3 days by default) and late-fee grace period are in School settings." />
      <Tabs tabs={[{ value: "structures", label: "Structures & installments" }, { value: "categories", label: "Categories" }, { value: "discounts", label: "Scholarships & discounts" }]} value={tab} onChange={setTab} />
      {tab === "structures" ? <Structures /> : tab === "categories" ? <Categories /> : <Discounts />}
    </>
  );
}
