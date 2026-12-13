"use client";
import { useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { upload, openFile } from "@/lib/api";
import { Button, useToast } from "@/components/ui";

export type Att = { id: string; name: string };

/** Uploads files immediately (server sniffs type; PDF/JPEG/PNG/WEBP up to 5 MB) and reports their ids. */
export function AttachmentPicker({ value, onChange, max = 5, publicImage = false, accept = "application/pdf,image/jpeg,image/png,image/webp" }: { value: Att[]; onChange: (v: Att[]) => void; max?: number; publicImage?: boolean; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const pick = async (files: FileList | null) => {
    if (!files) return;
    setBusy(true);
    const out = [...value];
    for (const f of Array.from(files).slice(0, max - value.length)) {
      try { const r = await upload(f, { publicImage }); out.push({ id: r.id, name: r.name }); } catch (e) { toast.error(e); }
    }
    onChange(out);
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  return (
    <div>
      <ul className="mb-2 space-y-1">
        {value.map((a) => (
          <li key={a.id} className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1 text-sm">
            <Paperclip className="size-3.5 text-slate-400" /><span className="flex-1 truncate">{a.name}</span>
            <button type="button" onClick={() => onChange(value.filter((x) => x.id !== a.id))} aria-label={`Remove ${a.name}`} className="text-slate-400 hover:text-red-600"><X className="size-4" /></button>
          </li>
        ))}
      </ul>
      {value.length < max && <>
        <input ref={ref} type="file" multiple={max > 1} accept={accept} className="hidden" onChange={(e) => pick(e.target.files)} />
        <Button type="button" size="sm" variant="outline" loading={busy} onClick={() => ref.current?.click()}><Paperclip className="size-4" /> Attach file</Button>
        <p className="mt-1 text-xs text-slate-500">PDF or image, up to 5 MB each.</p>
      </>}
    </div>
  );
}

export function AttachmentLinks({ ids, label = "Attachment" }: { ids: string[]; label?: string }) {
  if (!ids?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {ids.map((id, i) => (
        <button key={id} type="button" onClick={() => openFile(id)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-brand-700 hover:bg-brand-50">
          <Paperclip className="size-3.5" /> {label} {ids.length > 1 ? i + 1 : ""}
        </button>
      ))}
    </div>
  );
}
