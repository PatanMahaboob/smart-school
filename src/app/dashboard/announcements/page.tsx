"use client";
import { useState } from "react";
import { Ban, Pencil, Plus, Send } from "lucide-react";
import { useApi, post, put, qs } from "@/lib/api";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Table, Textarea, useAction } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";
import { useStructure } from "@/components/app/SectionSelect";
import { AttachmentLinks, AttachmentPicker, type Att } from "@/components/app/Attachments";

type A = { id: string; type: string; title: string; body: string; audience: string; status: string; publishAt: string | null; publishedAt: string | null; eventDate: string | null; eventEndDate: string | null; showOnWebsite: boolean; notifyParents: boolean; attachmentIds: string[]; createdAt: string; recipients: { classId: string | null; sectionId: string | null }[]; delivery: Record<string, number> };
const TYPES = ["GENERAL", "HOLIDAY", "EXAMINATION", "PARENT_MEETING", "EVENT", "FEE_REMINDER", "EMERGENCY", "TRANSPORT"];
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");

const blank = { type: "GENERAL", title: "", body: "", audience: "ALL", classIds: [] as string[], sectionIds: [] as string[], publishAt: "", eventDate: "", eventEndDate: "", showOnWebsite: true, notifyParents: true, attachments: [] as Att[] };

export default function AnnouncementsPage() {
  const [f, set] = useFilters({ status: "", type: "" });
  const { data, error, mutate } = useApi<{ items: A[]; total: number }>(`/api/announcements${qs({ ...f, pageSize: 20 })}`);
  const { data: s } = useStructure();
  const [edit, setEdit] = useState<A | "new" | null>(null);
  const [form, setForm] = useState(blank);
  const open = (a: A | "new") => {
    setEdit(a);
    setForm(a === "new" ? blank : {
      type: a.type, title: a.title, body: a.body, audience: a.audience, classIds: a.recipients.map((r) => r.classId).filter(Boolean) as string[], sectionIds: a.recipients.map((r) => r.sectionId).filter(Boolean) as string[],
      publishAt: toLocalInput(a.publishAt), eventDate: a.eventDate?.slice(0, 10) ?? "", eventEndDate: a.eventEndDate?.slice(0, 10) ?? "", showOnWebsite: a.showOnWebsite, notifyParents: a.notifyParents, attachments: a.attachmentIds.map((id, i) => ({ id, name: `Attachment ${i + 1}` })),
    });
  };
  const save = useAction((action: "draft" | "publish" | "schedule") => {
    const body = {
      type: form.type, title: form.title, body: form.body, audience: form.audience, classIds: form.audience === "TARGETED" ? form.classIds : [], sectionIds: form.audience === "TARGETED" ? form.sectionIds : [],
      publishAt: action === "schedule" && form.publishAt ? new Date(form.publishAt).toISOString() : null, eventDate: form.eventDate || null, eventEndDate: form.eventEndDate || null,
      showOnWebsite: form.showOnWebsite, notifyParents: form.notifyParents, attachmentIds: form.attachments.map((x) => x.id), action,
    };
    return edit === "new" ? post("/api/announcements", body) : put(`/api/announcements/${(edit as A).id}`, body);
  }, { success: "Announcement saved", onDone: () => { setEdit(null); mutate(); } });
  const publish = useAction((id: string) => post<{ published: boolean; notified: number }>(`/api/announcements/${id}/publish`), { success: (r) => (r.published ? `Published — ${r.notified} notification(s) queued` : "Already published"), onDone: () => mutate() });
  const cancel = useAction((id: string) => post<{ cancelledNotifications: number }>(`/api/announcements/${id}/cancel`), { success: (r) => `Cancelled — ${r.cancelledNotifications} pending notification(s) withdrawn`, onDone: () => mutate() });
  const toggle = (k: "classIds" | "sectionIds", id: string) => setForm({ ...form, [k]: form[k].includes(id) ? form[k].filter((x) => x !== id) : [...form[k], id] });
  const valid = form.title.length >= 3 && form.body.length >= 3 && (form.type !== "HOLIDAY" || form.eventDate) && (form.audience !== "TARGETED" || form.classIds.length + form.sectionIds.length > 0);
  return (
    <>
      <PageHeader title="Announcements" description="Holiday notices appear on the website, parent portal and are sent by WhatsApp/email." actions={<Button onClick={() => open("new")}><Plus className="size-4" /> New announcement</Button>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Select value={f.status} onChange={(e) => set({ status: e.target.value })} className="max-w-40" aria-label="Status"><option value="">All statuses</option>{["DRAFT", "SCHEDULED", "PUBLISHED", "CANCELLED"].map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</Select>
          <Select value={f.type} onChange={(e) => set({ type: e.target.value })} className="max-w-48" aria-label="Type"><option value="">All types</option>{TYPES.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</Select>
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No announcements" /> : (
          <>
            <Table>
              <thead><tr><th>Announcement</th><th>Audience</th><th>When</th><th>Delivery</th><th>Status</th><th /></tr></thead>
              <tbody>{data.items.map((a) => (
                <tr key={a.id}>
                  <td className="max-w-md"><div className="flex items-center gap-2"><Badge tone={a.type === "HOLIDAY" ? "purple" : a.type === "EMERGENCY" ? "red" : "blue"}>{titleCase(a.type)}</Badge><span className="font-medium">{a.title}</span></div><p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.body}</p>{a.eventDate && <p className="text-xs text-slate-600">📅 {fmtDate(a.eventDate)}{a.eventEndDate && ` – ${fmtDate(a.eventEndDate)}`}</p>}<AttachmentLinks ids={a.attachmentIds} /></td>
                  <td>{a.audience === "ALL" ? "Everyone" : a.audience === "STAFF" ? "Staff only" : `${a.recipients.length} class/section(s)`}<div className="text-xs text-slate-500">{a.showOnWebsite && "Website · "}{a.notifyParents ? "Notify parents" : "Portal only"}</div></td>
                  <td className="whitespace-nowrap text-xs">{a.publishedAt ? `Published ${fmtDateTime(a.publishedAt)}` : a.publishAt ? `Scheduled ${fmtDateTime(a.publishAt)}` : `Created ${fmtDateTime(a.createdAt)}`}</td>
                  <td className="text-xs">{Object.keys(a.delivery).length ? Object.entries(a.delivery).map(([k, v]) => <div key={k}>{titleCase(k)}: {v}</div>) : "—"}</td>
                  <td><StatusBadge status={a.status} /></td>
                  <td className="whitespace-nowrap">
                    {["DRAFT", "SCHEDULED"].includes(a.status) && <>
                      <Button size="sm" variant="ghost" onClick={() => open(a)}><Pencil className="size-4" /> Edit</Button>
                      <Button size="sm" variant="outline" onClick={() => publish.run(a.id)}><Send className="size-4" /> Publish now</Button>
                    </>}
                    {a.status !== "CANCELLED" && <Button size="sm" variant="ghost" onClick={() => confirm("Cancel this announcement? It is removed from the website and portals, and unsent notifications are withdrawn.") && cancel.run(a.id)}><Ban className="size-4" /> Cancel</Button>}
                  </td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={f.page} pageSize={20} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      <Modal size="xl" open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "New announcement" : "Edit announcement"} footer={<>
        <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
        <Button variant="outline" loading={save.loading} disabled={!valid} onClick={() => save.run("draft")}>Save draft</Button>
        <Button variant="outline" loading={save.loading} disabled={!valid || !form.publishAt} onClick={() => save.run("schedule")}>Schedule</Button>
        <Button loading={save.loading} disabled={!valid} onClick={() => save.run("publish")}><Send className="size-4" /> Publish now</Button>
      </>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</Select></Field>
          <Field label="Audience"><Select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}><option value="ALL">Everyone (parents, students, staff)</option><option value="TARGETED">Selected classes / sections</option><option value="STAFF">Staff only</option></Select></Field>
          <Field label="Title" required className="sm:col-span-2"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Message" required className="sm:col-span-2"><Textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          {["HOLIDAY", "PARENT_MEETING", "EVENT", "EXAMINATION"].includes(form.type) && <>
            <Field label={form.type === "HOLIDAY" ? "Holiday from" : "Date"} required={form.type === "HOLIDAY"}><Input type="date" value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} /></Field>
            <Field label="Until (optional)"><Input type="date" value={form.eventEndDate} min={form.eventDate} onChange={(e) => setForm({ ...form, eventEndDate: e.target.value })} /></Field>
          </>}
          {form.audience === "TARGETED" && s && (
            <div className="sm:col-span-2">
              <p className="label">Target classes or individual sections</p>
              <div className="grid max-h-56 gap-2 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
                {s.classes.map((c) => (
                  <div key={c.id} className="text-sm">
                    <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={form.classIds.includes(c.id)} onChange={() => toggle("classIds", c.id)} /> {c.name} (all)</label>
                    {!form.classIds.includes(c.id) && c.sections.length > 1 && <div className="ml-5 flex gap-3">{c.sections.map((x) => <label key={x.id} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={form.sectionIds.includes(x.id)} onChange={() => toggle("sectionIds", x.id)} />{x.name}</label>)}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
          <Field label="Schedule publish time (optional)" hint="Used by 'Schedule'"><Input type="datetime-local" value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} /></Field>
          <div className="space-y-2 self-end pb-1 text-sm">
            <label className={`flex items-center gap-2 ${form.audience !== "ALL" ? "opacity-50" : ""}`}><input type="checkbox" disabled={form.audience !== "ALL"} checked={form.showOnWebsite && form.audience === "ALL"} onChange={(e) => setForm({ ...form, showOnWebsite: e.target.checked })} /> Show on public website</label>
            <label className={`flex items-center gap-2 ${form.audience === "STAFF" ? "opacity-50" : ""}`}><input type="checkbox" disabled={form.audience === "STAFF"} checked={form.notifyParents && form.audience !== "STAFF"} onChange={(e) => setForm({ ...form, notifyParents: e.target.checked })} /> Notify parents (WhatsApp / email / in-app)</label>
          </div>
          <div className="sm:col-span-2"><p className="label">Attachments</p><AttachmentPicker value={form.attachments} onChange={(a) => setForm({ ...form, attachments: a })} /></div>
        </div>
      </Modal>
    </>
  );
}
