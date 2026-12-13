"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useApi, put, post, del, upload } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { ICON_NAMES } from "@/components/site/icons";
import { Badge, Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Table, Tabs, Textarea, useAction, useToast } from "@/components/ui";

type Item = { title: string; text?: string; icon?: string };
type Block = { key: string; title: string | null; subtitle: string | null; body: string | null; imageFileId: string | null; items: Item[] | null; updatedAt: string };
type Gal = { id: string; fileId: string; caption: string | null; album: string };
type Ev = { id: string; title: string; description: string; startsAt: string; endsAt: string | null; location: string | null; imageFileId: string | null; isPublic: boolean };
type Tm = { id: string; author: string; role: string; quote: string; isPublished: boolean };
type CMS = { blockTypes: Record<string, string>; blocks: Record<string, Block>; gallery: Gal[]; events: Ev[]; testimonials: Tm[] };
const LIST_BLOCKS = ["academics", "facilities", "achievements"];
const ICONS = ICON_NAMES;
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");

function ImagePick({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      {value && <img src={`/api/files/public/${value}`} alt="" className="h-16 w-24 rounded border object-cover" />}
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
        <Upload className="size-4" /> {busy ? "Uploading…" : value ? "Replace" : "Upload image"}
        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { onChange((await upload(f, { publicImage: true })).id); } catch (er) { toast.error(er); } setBusy(false); }} />
      </label>
      {value && <Button size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
    </div>
  );
}

function BlockEditor({ k, label, block, onDone, onClose }: { k: string; label: string; block?: Block; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ title: block?.title ?? "", subtitle: block?.subtitle ?? "", body: block?.body ?? "", imageFileId: block?.imageFileId ?? null, items: block?.items ?? [] });
  const save = useAction(() => put(`/api/cms/blocks/${k}`, { title: f.title || null, subtitle: f.subtitle || null, body: f.body || null, imageFileId: f.imageFileId, items: LIST_BLOCKS.includes(k) || f.items.length ? f.items : null }), { success: "Published to the website", onDone });
  return (
    <Modal open size="xl" onClose={onClose} title={label} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save & publish</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Heading"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Sub-heading"><Input value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} /></Field>
        <Field label="Text" hint="Blank line = new paragraph" className="sm:col-span-2"><Textarea rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <div className="sm:col-span-2"><p className="label">Image</p><ImagePick value={f.imageFileId} onChange={(imageFileId) => setF({ ...f, imageFileId })} /></div>
      </div>
      {(LIST_BLOCKS.includes(k) || f.items.length > 0) && (
        <div className="mt-4">
          <p className="label">List items</p>
          <div className="space-y-2">
            {f.items.map((it, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[1fr_2fr_10rem_auto]">
                <Input placeholder="Title" value={it.title} onChange={(e) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} aria-label="Item title" />
                <Input placeholder="Description" value={it.text ?? ""} onChange={(e) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} aria-label="Item text" />
                <Select value={it.icon ?? ""} onChange={(e) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, icon: e.target.value } : x)) })} aria-label="Icon"><option value="">No icon</option>{ICONS.map((x) => <option key={x}>{x}</option>)}</Select>
                <Button variant="ghost" onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== i) })} aria-label="Remove item"><Trash2 className="size-4" /></Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setF({ ...f, items: [...f.items, { title: "", text: "", icon: "" }] })}><Plus className="size-4" /> Add item</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Gallery({ d, reload }: { d: CMS; reload: () => void }) {
  const [f, setF] = useState({ fileId: null as string | null, caption: "", album: "General" });
  const add = useAction(() => post("/api/cms/gallery", { fileId: f.fileId, caption: f.caption || undefined, album: f.album }), { success: "Photo added", onDone: () => { setF({ fileId: null, caption: "", album: f.album }); reload(); } });
  const remove = useAction((id: string) => del(`/api/cms/gallery/${id}`), { success: "Photo removed", onDone: reload });
  return (
    <Card>
      <CardHeader title="Gallery" />
      <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 px-5 pb-4">
        <ImagePick value={f.fileId} onChange={(fileId) => setF({ ...f, fileId })} />
        <Input placeholder="Caption" value={f.caption} onChange={(e) => setF({ ...f, caption: e.target.value })} className="max-w-xs" aria-label="Caption" />
        <Input placeholder="Album" value={f.album} onChange={(e) => setF({ ...f, album: e.target.value })} className="max-w-40" aria-label="Album" />
        <Button loading={add.loading} disabled={!f.fileId} onClick={() => add.run()}>Add to gallery</Button>
      </div>
      {d.gallery.length === 0 ? <Empty title="No photos" /> : (
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4 lg:grid-cols-6">
          {d.gallery.map((g) => (
            <figure key={g.id} className="group relative overflow-hidden rounded-lg border">
              <img src={`/api/files/public/${g.fileId}`} alt={g.caption ?? ""} className="aspect-[4/3] w-full object-cover" />
              <figcaption className="truncate p-1.5 text-xs">{g.caption} <Badge className="ml-1">{g.album}</Badge></figcaption>
              <button onClick={() => confirm("Remove this photo from the website?") && remove.run(g.id)} className="absolute top-1 right-1 rounded bg-white/90 p-1 text-red-600 opacity-0 shadow group-hover:opacity-100 focus:opacity-100" aria-label="Remove photo"><Trash2 className="size-4" /></button>
            </figure>
          ))}
        </div>
      )}
    </Card>
  );
}

function Events({ d, reload }: { d: CMS; reload: () => void }) {
  const [e, setE] = useState<(Omit<Ev, "id"> & { id?: string }) | null>(null);
  const save = useAction(() => (e!.id ? put(`/api/cms/events/${e!.id}`, body()) : post("/api/cms/events", body())), { success: "Event saved", onDone: () => { setE(null); reload(); } });
  const remove = useAction((id: string) => del(`/api/cms/events/${id}`), { success: "Event deleted", onDone: reload });
  const body = () => ({ title: e!.title, description: e!.description, startsAt: new Date(e!.startsAt).toISOString(), endsAt: e!.endsAt ? new Date(e!.endsAt).toISOString() : null, location: e!.location || undefined, imageFileId: e!.imageFileId, isPublic: e!.isPublic });
  return (
    <Card>
      <CardHeader title="Events" actions={<Button size="sm" onClick={() => setE({ title: "", description: "", startsAt: "", endsAt: null, location: "", imageFileId: null, isPublic: true })}><Plus className="size-4" /> Add event</Button>} />
      {d.events.length === 0 ? <Empty title="No events" /> : (
        <Table><thead><tr><th>Event</th><th>When</th><th>Where</th><th>Visibility</th><th /></tr></thead>
          <tbody>{d.events.map((x) => (
            <tr key={x.id}><td className="font-medium">{x.title}</td><td className="text-xs">{fmtDateTime(x.startsAt)}</td><td>{x.location}</td><td>{x.isPublic ? <Badge tone="green">Public</Badge> : <Badge>Hidden</Badge>}</td>
              <td className="whitespace-nowrap"><Button size="sm" variant="ghost" onClick={() => setE({ ...x, startsAt: toLocalInput(x.startsAt), endsAt: toLocalInput(x.endsAt) || null })}><Pencil className="size-4" /></Button><Button size="sm" variant="ghost" onClick={() => confirm("Delete event?") && remove.run(x.id)}><Trash2 className="size-4" /></Button></td></tr>
          ))}</tbody>
        </Table>
      )}
      <Modal size="lg" open={!!e} onClose={() => setE(null)} title={e?.id ? "Edit event" : "New event"} footer={<><Button variant="ghost" onClick={() => setE(null)}>Cancel</Button><Button loading={save.loading} disabled={!e?.title || !e?.startsAt || (e?.description.length ?? 0) < 3} onClick={() => save.run()}>Save</Button></>}>
        {e && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2"><Input value={e.title} onChange={(v) => setE({ ...e, title: v.target.value })} /></Field>
          <Field label="Starts"><Input type="datetime-local" value={e.startsAt} onChange={(v) => setE({ ...e, startsAt: v.target.value })} /></Field>
          <Field label="Ends"><Input type="datetime-local" value={e.endsAt ?? ""} onChange={(v) => setE({ ...e, endsAt: v.target.value || null })} /></Field>
          <Field label="Location" className="sm:col-span-2"><Input value={e.location ?? ""} onChange={(v) => setE({ ...e, location: v.target.value })} /></Field>
          <Field label="Description" className="sm:col-span-2"><Textarea rows={4} value={e.description} onChange={(v) => setE({ ...e, description: v.target.value })} /></Field>
          <div className="sm:col-span-2"><p className="label">Image</p><ImagePick value={e.imageFileId} onChange={(imageFileId) => setE({ ...e, imageFileId })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.isPublic} onChange={(v) => setE({ ...e, isPublic: v.target.checked })} /> Show on website</label>
        </div>}
      </Modal>
    </Card>
  );
}

function Testimonials({ d, reload }: { d: CMS; reload: () => void }) {
  const [t, setT] = useState<(Omit<Tm, "id"> & { id?: string }) | null>(null);
  const save = useAction(() => { const b = { author: t!.author, role: t!.role, quote: t!.quote, isPublished: t!.isPublished }; return t!.id ? put(`/api/cms/testimonials/${t!.id}`, b) : post("/api/cms/testimonials", b); }, { success: "Testimonial saved", onDone: () => { setT(null); reload(); } });
  const remove = useAction((id: string) => del(`/api/cms/testimonials/${id}`), { success: "Deleted", onDone: reload });
  return (
    <Card>
      <CardHeader title="Testimonials" actions={<Button size="sm" onClick={() => setT({ author: "", role: "", quote: "", isPublished: true })}><Plus className="size-4" /> Add</Button>} />
      {d.testimonials.length === 0 ? <Empty title="No testimonials" /> : (
        <ul className="divide-y divide-slate-100">{d.testimonials.map((x) => (
          <li key={x.id} className="flex items-start gap-4 px-5 py-3"><div className="flex-1"><p className="text-sm italic">“{x.quote}”</p><p className="mt-1 text-xs text-slate-500">— {x.author}, {x.role} {!x.isPublished && <Badge>Hidden</Badge>}</p></div>
            <Button size="sm" variant="ghost" onClick={() => setT(x)}><Pencil className="size-4" /></Button><Button size="sm" variant="ghost" onClick={() => confirm("Delete testimonial?") && remove.run(x.id)}><Trash2 className="size-4" /></Button></li>
        ))}</ul>
      )}
      <Modal open={!!t} onClose={() => setT(null)} title="Testimonial" footer={<><Button variant="ghost" onClick={() => setT(null)}>Cancel</Button><Button loading={save.loading} disabled={!t || t.author.length < 2 || t.role.length < 2 || t.quote.length < 10} onClick={() => save.run()}>Save</Button></>}>
        {t && <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Name"><Input value={t.author} onChange={(e) => setT({ ...t, author: e.target.value })} /></Field><Field label="Role" hint="e.g. Parent of Class 4 student"><Input value={t.role} onChange={(e) => setT({ ...t, role: e.target.value })} /></Field></div>
          <Field label="Quote"><Textarea rows={4} value={t.quote} onChange={(e) => setT({ ...t, quote: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={t.isPublished} onChange={(e) => setT({ ...t, isPublished: e.target.checked })} /> Published</label>
        </div>}
      </Modal>
    </Card>
  );
}

export default function CMSPage() {
  const { data, error, mutate } = useApi<CMS>("/api/cms");
  const [tab, setTab] = useState<"pages" | "gallery" | "events" | "testimonials">("pages");
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => { if (editing === null) mutate(); }, [editing, mutate]);
  return (
    <>
      <PageHeader title="Website content" description="Changes go live on the public website immediately. Notices are managed under Announcements." actions={<Button variant="outline" href="/" ><ExternalLink className="size-4" /> View website</Button>} />
      <Tabs tabs={[{ value: "pages", label: "Page sections" }, { value: "gallery", label: "Gallery" }, { value: "events", label: "Events" }, { value: "testimonials", label: "Testimonials" }]} value={tab} onChange={setTab} />
      {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : tab === "pages" ? (
        <Card>
          <Table>
            <thead><tr><th>Section</th><th>Heading</th><th>Last updated</th><th /></tr></thead>
            <tbody>{Object.entries(data.blockTypes).map(([k, label]) => (
              <tr key={k}><td className="font-medium">{label}</td><td className="max-w-sm truncate text-slate-500">{data.blocks[k]?.title ?? <span className="text-amber-700">Not set — default text shown</span>}</td><td className="text-xs">{data.blocks[k] ? fmtDateTime(data.blocks[k].updatedAt) : "—"}</td><td><Button size="sm" variant="ghost" onClick={() => setEditing(k)}><Pencil className="size-4" /> Edit</Button></td></tr>
            ))}</tbody>
          </Table>
          {editing && <BlockEditor k={editing} label={data.blockTypes[editing]} block={data.blocks[editing]} onClose={() => setEditing(null)} onDone={() => setEditing(null)} />}
        </Card>
      ) : tab === "gallery" ? <Gallery d={data} reload={() => mutate()} /> : tab === "events" ? <Events d={data} reload={() => mutate()} /> : <Testimonials d={data} reload={() => mutate()} />}
    </>
  );
}
