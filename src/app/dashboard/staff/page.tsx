"use client";
import { useEffect, useState } from "react";
import { KeyRound, Pencil, Plus } from "lucide-react";
import { useApi, qs, post, patch } from "@/lib/api";
import { fmtDate, todayIso, titleCase } from "@/lib/format";
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Table, Tabs, Textarea, useAction } from "@/components/ui";
import { useCan } from "@/components/app/AppShell";
import { ROLE_LABELS } from "@/lib/permissions";

type S = { id: string; employeeId: string; name: string; type: "TEACHING" | "NON_TEACHING"; designation: string; department: string | null; qualifications: string | null; phone: string; email: string | null; address: string | null; joinedOn: string; isActive: boolean; roles: string[]; hasLogin: boolean; activated: boolean; username?: string; teacher: { specialization: string | null; bio: string | null; showOnWebsite: boolean } | null };
const STAFF_ROLES = ["SCHOOL_ADMIN", "RECEPTIONIST", "TEACHER", "ACCOUNTANT"] as const;
const blank = { name: "", type: "TEACHING", designation: "", department: "", qualifications: "", phone: "", email: "", address: "", joinedOn: todayIso(), roles: ["TEACHER"] as string[], specialization: "", bio: "", showOnWebsite: false, isActive: true };

function Directory() {
  const can = useCan();
  const [q, setQ] = useState("");
  const { data, error, mutate } = useApi<S[]>(`/api/staff${qs({ q })}`);
  const [editing, setEditing] = useState<S | "new" | null>(null);
  const [form, setForm] = useState(blank);
  const [link, setLink] = useState<string | null>(null);
  const opt = (v: string) => v.trim() || undefined;
  const save = useAction(async () => {
    const body = { ...form, department: opt(form.department), qualifications: opt(form.qualifications), email: opt(form.email), address: opt(form.address), specialization: opt(form.specialization), bio: opt(form.bio) };
    if (editing === "new") { const { isActive: _i, ...b } = body; void _i; return post<{ activationLink: string | null; employeeId: string }>("/api/staff", b); }
    await patch(`/api/staff/${(editing as S).id}`, body);
    return { activationLink: null, employeeId: (editing as S).employeeId };
  }, { success: (r) => `Saved ${r.employeeId}`, onDone: (r) => { setEditing(null); if (r.activationLink) setLink(r.activationLink); mutate(); } });
  const act = useAction((id: string) => post<{ link: string }>(`/api/staff/${id}/activation`), { onDone: (r) => setLink(r.link) });
  const open = (s: S | "new") => {
    setEditing(s);
    setForm(s === "new" ? blank : { name: s.name, type: s.type, designation: s.designation, department: s.department ?? "", qualifications: s.qualifications ?? "", phone: s.phone, email: s.email ?? "", address: s.address ?? "", joinedOn: s.joinedOn.slice(0, 10), roles: s.roles.filter((r) => (STAFF_ROLES as readonly string[]).includes(r)), specialization: s.teacher?.specialization ?? "", bio: s.teacher?.bio ?? "", showOnWebsite: s.teacher?.showOnWebsite ?? false, isActive: s.isActive });
  };
  const set = (k: keyof typeof blank, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Search name, employee id, phone…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" aria-label="Search" />
          {can("staff.write") && <Button onClick={() => open("new")}><Plus className="size-4" /> Add staff</Button>}
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No staff found" /> : (
          <Table>
            <thead><tr><th>Employee</th><th>Designation</th><th>Contact</th><th>Login roles</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id}>
                  <td><p className="font-medium">{s.name}</p><p className="font-mono text-xs text-slate-500">{s.employeeId}</p></td>
                  <td>{s.designation}<div className="text-xs text-slate-500">{s.type === "TEACHING" ? "Teaching" : "Non-teaching"}{s.department && ` · ${s.department}`}</div></td>
                  <td>{s.phone}{s.email && <div className="text-xs text-slate-500">{s.email}</div>}</td>
                  <td className="space-x-1">{s.roles.length ? s.roles.map((r) => <Badge key={r} tone="blue">{ROLE_LABELS[r as keyof typeof ROLE_LABELS] ?? r}</Badge>) : <span className="text-xs text-slate-400">No login</span>}{s.hasLogin && !s.activated && <Badge tone="amber">Not activated</Badge>}</td>
                  <td><StatusBadge status={s.isActive ? "ACTIVE" : "INACTIVE"} /></td>
                  <td className="whitespace-nowrap">{can("staff.write") && <>
                    <Button size="sm" variant="ghost" onClick={() => open(s)}><Pencil className="size-4" /> Edit</Button>
                    {s.hasLogin && <Button size="sm" variant="ghost" onClick={() => act.run(s.id)}><KeyRound className="size-4" /> Link</Button>}
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal size="lg" open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "Add staff member" : "Edit staff member"} footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required><Input value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Type" required><Select value={form.type} onChange={(e) => set("type", e.target.value)} disabled={editing !== "new"}><option value="TEACHING">Teaching</option><option value="NON_TEACHING">Non-teaching</option></Select></Field>
          <Field label="Designation" required><Input value={form.designation} onChange={(e) => set("designation", e.target.value)} /></Field>
          <Field label="Department"><Input value={form.department} onChange={(e) => set("department", e.target.value)} /></Field>
          <Field label="Mobile" required><Input value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="Email" hint="Required when the staff member gets a login"><Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
          <Field label="Joined on" required><Input type="date" value={form.joinedOn} onChange={(e) => set("joinedOn", e.target.value)} /></Field>
          <Field label="Qualifications"><Input value={form.qualifications} onChange={(e) => set("qualifications", e.target.value)} /></Field>
          <Field label="Address" className="sm:col-span-2"><Input value={form.address} onChange={(e) => set("address", e.target.value)} /></Field>
          {form.type === "TEACHING" && <>
            <Field label="Specialization"><Input value={form.specialization} onChange={(e) => set("specialization", e.target.value)} /></Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={form.showOnWebsite} onChange={(e) => set("showOnWebsite", e.target.checked)} /> Show on website faculty page</label>
            <Field label="Short bio (website)" className="sm:col-span-2"><Textarea rows={2} value={form.bio} onChange={(e) => set("bio", e.target.value)} /></Field>
          </>}
        </div>
        <fieldset className="mt-4">
          <legend className="label">System access (roles)</legend>
          <div className="flex flex-wrap gap-4">
            {STAFF_ROLES.map((r) => (
              <label key={r} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.roles.includes(r)} disabled={!!editing && editing !== "new" && !editing.hasLogin} onChange={(e) => set("roles", e.target.checked ? [...form.roles, r] : form.roles.filter((x) => x !== r))} /> {ROLE_LABELS[r]}
              </label>
            ))}
          </div>
          {editing !== "new" && editing && !editing.hasLogin && <p className="mt-1 text-xs text-slate-500">This staff member was created without a login.</p>}
        </fieldset>
        {editing !== "new" && <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Active (unchecking revokes login and signs them out)</label>}
      </Modal>
      <Modal open={!!link} onClose={() => setLink(null)} title="One-time account link" footer={<Button onClick={() => { navigator.clipboard?.writeText(link!); setLink(null); }}>Copy & close</Button>}>
        <Alert tone="info">Share this link with the staff member so they can set their password. It expires and works once.</Alert>
        <code className="mt-3 block rounded-lg bg-slate-100 p-3 text-xs break-all">{link}</code>
      </Modal>
    </>
  );
}

type Day = { id: string; name: string; employeeId: string; designation: string; status: string | null; onApprovedLeave: boolean };
function StaffAttendance() {
  const [date, setDate] = useState(todayIso());
  const { data, error, mutate } = useApi<Day[]>(`/api/staff/attendance?date=${date}`);
  const [marks, setMarks] = useState<Record<string, string>>({});
  useEffect(() => { if (data) setMarks(Object.fromEntries(data.map((d) => [d.id, d.status ?? "PRESENT"]))); }, [data]);
  const save = useAction(() => post("/api/staff/attendance", { date, entries: Object.entries(marks).map(([staffId, status]) => ({ staffId, status })) }), { success: "Staff attendance saved", onDone: () => mutate() });
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className="w-44" aria-label="Date" />
        <span className="text-sm text-slate-500">{fmtDate(date, { weekday: "long", day: "numeric", month: "long" })}</span>
        <Button className="ml-auto" loading={save.loading} disabled={!data?.length} onClick={() => save.run()}>Save attendance</Button>
      </div>
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <Table>
          <thead><tr><th>Staff</th><th>Designation</th><th>Status</th></tr></thead>
          <tbody>{data.map((s) => (
            <tr key={s.id}>
              <td className="font-medium">{s.name} <span className="font-mono text-xs text-slate-400">{s.employeeId}</span>{s.onApprovedLeave && <Badge tone="purple" className="ml-2">On approved leave</Badge>}</td>
              <td>{s.designation}</td>
              <td><div className="flex gap-1">{["PRESENT", "ABSENT", "LATE", "LEAVE"].map((st) => (
                <button key={st} onClick={() => setMarks({ ...marks, [s.id]: st })} className={`chip ${marks[s.id] === st ? "chip-active" : ""}`}>{titleCase(st)}</button>
              ))}</div></td>
            </tr>
          ))}</tbody>
        </Table>
      )}
    </Card>
  );
}

export default function StaffPage() {
  const can = useCan();
  const [tab, setTab] = useState<"dir" | "att">("dir");
  return (
    <>
      <PageHeader title="Staff" description="Teaching and non-teaching staff, logins and daily attendance" />
      {can("staff.write") && <Tabs tabs={[{ value: "dir", label: "Directory" }, { value: "att", label: "Staff attendance" }]} value={tab} onChange={setTab} />}
      {tab === "dir" ? <Directory /> : <StaffAttendance />}
    </>
  );
}
