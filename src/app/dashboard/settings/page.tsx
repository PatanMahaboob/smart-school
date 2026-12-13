"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApi, put, upload } from "@/lib/api";
import { Alert, Button, Card, CardHeader, ErrorState, Field, Input, Loading, PageHeader, Textarea, useAction, useToast } from "@/components/ui";

type Band = { min: number; grade: string; remark?: string };
type S = {
  name: string; email: string | null; phone: string | null; address: string | null; city: string | null; state: string | null; pincode: string | null; logoFileId: string | null; timezone: string;
  settings: { tagline: string | null; principalName: string | null; absenceNotifyTime: string; feeReminderTime: string; feeReminderOffsets: number[]; feeReminderCustomDates: string[]; lateFeeGraceDays: number; passPercentage: string; gradingScale: Band[]; receiptFooter: string | null; mapEmbedUrl: string | null; socialLinks: Record<string, string> | null; dataRetentionDays: number } | null;
};
const n = (v: string) => (v.trim() === "" ? null : v);

export default function SettingsPage() {
  const toast = useToast();
  const { data, error, mutate } = useApi<S>("/api/settings");
  const [school, setSchool] = useState({ name: "", email: "", phone: "", address: "", city: "", state: "", pincode: "", logoFileId: "", timezone: "Asia/Kolkata" });
  const [st, setSt] = useState({ tagline: "", principalName: "", absenceNotifyTime: "10:00", feeReminderTime: "09:00", offsets: "-7, -3, 0, 3", customDates: "", lateFeeGraceDays: "0", passPercentage: "33", receiptFooter: "", mapEmbedUrl: "", facebook: "", instagram: "", youtube: "", x: "", dataRetentionDays: "365" });
  const [scale, setScale] = useState<Band[]>([]);
  useEffect(() => {
    if (!data) return;
    setSchool({ name: data.name, email: data.email ?? "", phone: data.phone ?? "", address: data.address ?? "", city: data.city ?? "", state: data.state ?? "", pincode: data.pincode ?? "", logoFileId: data.logoFileId ?? "", timezone: data.timezone });
    const s = data.settings;
    if (s) {
      setSt({ tagline: s.tagline ?? "", principalName: s.principalName ?? "", absenceNotifyTime: s.absenceNotifyTime, feeReminderTime: s.feeReminderTime, offsets: s.feeReminderOffsets.join(", "), customDates: s.feeReminderCustomDates.map((d) => d.slice(0, 10)).join(", "), lateFeeGraceDays: String(s.lateFeeGraceDays), passPercentage: String(Number(s.passPercentage)), receiptFooter: s.receiptFooter ?? "", mapEmbedUrl: s.mapEmbedUrl ?? "", facebook: s.socialLinks?.facebook ?? "", instagram: s.socialLinks?.instagram ?? "", youtube: s.socialLinks?.youtube ?? "", x: s.socialLinks?.x ?? "", dataRetentionDays: String(s.dataRetentionDays) });
      setScale(s.gradingScale);
    }
  }, [data]);
  const save = useAction(() => put("/api/settings", {
    school: { name: school.name, email: n(school.email), phone: n(school.phone), address: n(school.address), city: n(school.city), state: n(school.state), pincode: n(school.pincode), logoFileId: n(school.logoFileId), timezone: school.timezone },
    settings: {
      tagline: n(st.tagline), principalName: n(st.principalName), absenceNotifyTime: st.absenceNotifyTime, feeReminderTime: st.feeReminderTime,
      feeReminderOffsets: st.offsets.split(",").map((x) => x.trim()).filter(Boolean).map(Number), feeReminderCustomDates: st.customDates.split(",").map((x) => x.trim()).filter(Boolean),
      lateFeeGraceDays: Number(st.lateFeeGraceDays), passPercentage: Number(st.passPercentage), gradingScale: [...scale].sort((a, b) => b.min - a.min),
      receiptFooter: n(st.receiptFooter), mapEmbedUrl: st.mapEmbedUrl, socialLinks: { facebook: st.facebook, instagram: st.instagram, youtube: st.youtube, x: st.x }, dataRetentionDays: Number(st.dataRetentionDays),
    },
  }), { success: "Settings saved", onDone: () => mutate() });
  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!data) return <Loading />;
  const S_ = (k: keyof typeof school) => ({ value: school[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setSchool({ ...school, [k]: e.target.value }) });
  const T_ = (k: keyof typeof st) => ({ value: st[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setSt({ ...st, [k]: e.target.value }) });
  return (
    <>
      <PageHeader title="School settings" actions={<Button loading={save.loading} onClick={() => save.run()}>Save changes</Button>} />
      <div className="space-y-4">
        <Card>
          <CardHeader title="School profile" description="Shown on the website, receipts and report cards" />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="School name" required><Input {...S_("name")} /></Field>
            <Field label="Tagline"><Input {...T_("tagline")} /></Field>
            <Field label="Principal's name"><Input {...T_("principalName")} /></Field>
            <Field label="Email"><Input type="email" {...S_("email")} /></Field>
            <Field label="Phone"><Input {...S_("phone")} /></Field>
            <Field label="Timezone"><Input {...S_("timezone")} /></Field>
            <Field label="Address" className="sm:col-span-2 lg:col-span-3"><Input {...S_("address")} /></Field>
            <Field label="City"><Input {...S_("city")} /></Field>
            <Field label="State"><Input {...S_("state")} /></Field>
            <Field label="PIN code"><Input {...S_("pincode")} /></Field>
            <div>
              <p className="label">Logo</p>
              <div className="flex items-center gap-3">
                {school.logoFileId && <img src={`/api/files/public/${school.logoFileId}`} alt="Logo" className="size-12 rounded border object-contain" />}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" onChange={async (e) => { const fl = e.target.files?.[0]; if (!fl) return; try { const r = await upload(fl, { publicImage: true }); setSchool((s) => ({ ...s, logoFileId: r.id })); } catch (er) { toast.error(er); } }} aria-label="Upload logo" />
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Automation" description="Times are in the school timezone" />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Absence alert time" hint="Parents of absent students are notified once, at this time (or immediately if marked later)"><Input type="time" {...T_("absenceNotifyTime")} /></Field>
            <Field label="Fee reminder time"><Input type="time" {...T_("feeReminderTime")} /></Field>
            <Field label="Reminder offsets (days from due date)" hint="Negative = before due. Default −7, −3, 0, +3"><Input {...T_("offsets")} /></Field>
            <Field label="Extra reminder dates" hint="YYYY-MM-DD, comma separated"><Input {...T_("customDates")} placeholder="2026-12-20, 2027-01-05" /></Field>
            <Field label="Late fee grace period (days)"><Input type="number" {...T_("lateFeeGraceDays")} /></Field>
            <Field label="Log retention (days)" hint="Notification & audit log retention"><Input type="number" {...T_("dataRetentionDays")} /></Field>
          </div>
          <Alert tone="info" className="mx-5 mb-5">Reminders are only ever sent for invoices with an outstanding balance; they are re-checked just before sending.</Alert>
        </Card>
        <Card>
          <CardHeader title="Examinations & grading" />
          <div className="px-5 pb-5">
            <Field label="Overall pass percentage" className="max-w-48"><Input type="number" {...T_("passPercentage")} /></Field>
            <p className="label mt-4">Grading scale (minimum %)</p>
            <div className="space-y-2">
              {scale.map((b, i) => (
                <div key={i} className="flex gap-2">
                  <Input type="number" className="w-24" value={b.min} onChange={(e) => setScale(scale.map((x, j) => (j === i ? { ...x, min: Number(e.target.value) } : x)))} aria-label="Minimum %" />
                  <Input className="w-24" value={b.grade} onChange={(e) => setScale(scale.map((x, j) => (j === i ? { ...x, grade: e.target.value } : x)))} aria-label="Grade" />
                  <Input className="max-w-xs" value={b.remark ?? ""} onChange={(e) => setScale(scale.map((x, j) => (j === i ? { ...x, remark: e.target.value } : x)))} aria-label="Remark" />
                  <Button variant="ghost" onClick={() => setScale(scale.filter((_, j) => j !== i))} aria-label="Remove band"><Trash2 className="size-4" /></Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => setScale([...scale, { min: 0, grade: "", remark: "" }])}><Plus className="size-4" /> Add band</Button>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Website & receipts" />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field label="Receipt footer" className="sm:col-span-2"><Textarea rows={2} {...T_("receiptFooter")} /></Field>
            <Field label="Google Maps embed URL" hint="https://www.google.com/maps/embed?..." className="sm:col-span-2"><Input {...T_("mapEmbedUrl")} /></Field>
            <Field label="Facebook"><Input {...T_("facebook")} /></Field>
            <Field label="Instagram"><Input {...T_("instagram")} /></Field>
            <Field label="YouTube"><Input {...T_("youtube")} /></Field>
            <Field label="X / Twitter"><Input {...T_("x")} /></Field>
          </div>
        </Card>
      </div>
    </>
  );
}
