"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Paperclip, Trash2, Upload } from "lucide-react";
import { admissionSchema, ADMISSION_DOC_TYPES, BLOOD_GROUPS } from "@/lib/schemas";
import { useApi, post, upload, ApiError } from "@/lib/api";
import { Alert, Button, Card, Field, Input, Loading, Select } from "@/components/ui";

type Form = z.input<typeof admissionSchema>;
type DocKey = keyof typeof ADMISSION_DOC_TYPES;
type Opts = { school: { name: string }; years: { id: string; name: string; isCurrent: boolean; classes: { id: string; name: string }[] }[] };

export function AdmissionForm() {
  const { data: opts, error: optsErr } = useApi<Opts>("/api/public/admission-options");
  const [docs, setDocs] = useState<Partial<Record<DocKey, { id: string; name: string }>>>({});
  const [uploading, setUploading] = useState<DocKey | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState<{ applicationNo: string } | null>(null);
  const { register, handleSubmit, watch, setError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(admissionSchema),
    defaultValues: { nationality: "Indian", whatsappOptIn: true, gender: undefined },
  });
  const yearId = watch("academicYearId");
  const classes = opts?.years.find((y) => y.id === yearId)?.classes ?? [];

  const onFile = async (type: DocKey, file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setServerError(`${file.name} is larger than 5 MB`);
    setUploading(type);
    setServerError(null);
    try {
      const r = await upload(file, { anonymous: true });
      setDocs((d) => ({ ...d, [type]: { id: r.id, name: r.name } }));
    } catch (e) {
      setServerError((e as Error).message);
    } finally {
      setUploading(null);
    }
  };

  const onSubmit = async (values: Form) => {
    setServerError(null);
    const missing = (Object.keys(ADMISSION_DOC_TYPES) as DocKey[]).filter((k) => ADMISSION_DOC_TYPES[k].required && !docs[k]);
    if (missing.length) return setServerError(`Please upload: ${missing.map((m) => ADMISSION_DOC_TYPES[m].label).join(", ")}`);
    try {
      const r = await post<{ applicationNo: string }>("/api/public/admissions", {
        application: values,
        documents: Object.entries(docs).map(([type, f]) => ({ type, fileId: f!.id })),
      });
      setDone(r);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      const err = e as ApiError;
      const fe = (err.details as { fieldErrors?: Record<string, string[]> })?.fieldErrors;
      if (fe) for (const [k, v] of Object.entries(fe)) setError(k as keyof Form, { message: v[0] });
      setServerError(err.message);
    }
  };

  if (optsErr) return <Alert tone="error">Could not load admission options. Please refresh.</Alert>;
  if (!opts) return <Loading />;
  if (done) {
    return (
      <Card className="p-8 text-center">
        <CheckCircle2 className="mx-auto size-14 text-emerald-600" />
        <h2 className="mt-4 text-2xl font-bold">Application submitted</h2>
        <p className="mt-2 text-slate-600">Your application number is</p>
        <p className="mt-1 font-mono text-3xl font-bold tracking-wide text-brand-700" data-testid="application-no">{done.applicationNo}</p>
        <p className="mx-auto mt-4 max-w-md text-sm text-slate-600">Please save this number. A confirmation will be sent to your registered WhatsApp number / email if messaging is enabled for the school. You can track the status anytime using this number and your mobile number.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button href={`/admissions/track?no=${done.applicationNo}`}>Track application</Button>
          <Button variant="outline" href="/">Back to home</Button>
        </div>
      </Card>
    );
  }

  const e = (k: keyof Form) => errors[k]?.message as string | undefined;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">1. Admission details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Academic year" required error={e("academicYearId")}>
            <Select {...register("academicYearId")} defaultValue=""><option value="" disabled>Select</option>{opts.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select>
          </Field>
          <Field label="Class applying for" required error={e("applyingClassId")}>
            <Select {...register("applyingClassId")} defaultValue="" disabled={!yearId}><option value="" disabled>{yearId ? "Select" : "Choose year first"}</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">2. Student details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" required error={e("studentFirstName")}><Input {...register("studentFirstName")} autoComplete="off" /></Field>
          <Field label="Last name" required error={e("studentLastName")}><Input {...register("studentLastName")} autoComplete="off" /></Field>
          <Field label="Date of birth" required error={e("dob")}><Input type="date" {...register("dob")} /></Field>
          <Field label="Gender" required error={e("gender")}>
            <Select {...register("gender")} defaultValue=""><option value="" disabled>Select</option><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option></Select>
          </Field>
          <Field label="Nationality" required error={e("nationality")}><Input {...register("nationality")} /></Field>
          <Field label="Blood group" error={e("bloodGroup")}><Select {...register("bloodGroup")}><option value="">Not known</option>{BLOOD_GROUPS.map((b) => <option key={b}>{b}</option>)}</Select></Field>
          <Field label="Previous school" error={e("previousSchool")}><Input {...register("previousSchool")} /></Field>
          <Field label="Previous class" error={e("previousClass")}><Input {...register("previousClass")} placeholder="e.g. Class 3" /></Field>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">3. Parent / guardian details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Father's name" error={e("fatherName")}><Input {...register("fatherName")} /></Field>
          <Field label="Father's occupation"><Input {...register("fatherOccupation")} /></Field>
          <Field label="Mother's name" error={e("motherName")}><Input {...register("motherName")} /></Field>
          <Field label="Mother's occupation"><Input {...register("motherOccupation")} /></Field>
          <Field label="Guardian's name (if applicable)" error={e("guardianName")}><Input {...register("guardianName")} /></Field>
          <Field label="Primary contact person" required error={e("primaryContactName")} hint="Name of the parent who will use the parent portal"><Input {...register("primaryContactName")} /></Field>
          <Field label="Mobile number" required error={e("mobile")}><Input type="tel" inputMode="numeric" {...register("mobile")} placeholder="10-digit mobile" /></Field>
          <Field label="WhatsApp number" error={e("whatsappNumber")} hint="Leave blank if same as mobile"><Input type="tel" inputMode="numeric" {...register("whatsappNumber")} /></Field>
          <Field label="Email" error={e("email")}><Input type="email" {...register("email")} /></Field>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" {...register("whatsappOptIn")} className="mt-0.5 size-4 rounded border-slate-300" />
          I agree to receive admission updates, fee reminders and school notices on WhatsApp. (You can opt out anytime.)
        </label>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">4. Residential address</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Address" required error={e("addressLine")} className="sm:col-span-2"><Input {...register("addressLine")} autoComplete="street-address" /></Field>
          <Field label="City" required error={e("city")}><Input {...register("city")} autoComplete="address-level2" /></Field>
          <Field label="State" required error={e("state")}><Input {...register("state")} autoComplete="address-level1" /></Field>
          <Field label="PIN code" required error={e("pincode")}><Input inputMode="numeric" {...register("pincode")} autoComplete="postal-code" /></Field>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="mb-1 text-lg font-semibold">5. Documents</h2>
        <p className="mb-4 text-sm text-slate-500">PDF, JPG, PNG or WEBP · max 5 MB each. Files are stored privately and only visible to the admissions team.</p>
        <ul className="divide-y divide-slate-100">
          {(Object.keys(ADMISSION_DOC_TYPES) as DocKey[]).map((k) => (
            <li key={k} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-sm font-medium">{ADMISSION_DOC_TYPES[k].label} {ADMISSION_DOC_TYPES[k].required && <span className="text-red-600">*</span>}</p>
                {docs[k] && <p className="flex items-center gap-1 text-xs text-emerald-700"><Paperclip className="size-3" /> {docs[k]!.name}</p>}
              </div>
              <div className="flex gap-2">
                {docs[k] && <Button type="button" size="sm" variant="ghost" onClick={() => setDocs((d) => ({ ...d, [k]: undefined }))} aria-label={`Remove ${ADMISSION_DOC_TYPES[k].label}`}><Trash2 className="size-4" /></Button>}
                <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium hover:bg-slate-50">
                  <Upload className="size-3.5" /> {uploading === k ? "Uploading…" : docs[k] ? "Replace" : "Upload"}
                  <input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(ev) => onFile(k, ev.target.files?.[0])} data-doc={k} />
                </label>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-6">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" {...register("consent")} className="mt-0.5 size-4 rounded border-slate-300" />
          <span>I confirm that the information is correct and, as the parent/guardian, I consent to the school processing my child&apos;s personal data for admission purposes as described in the <Link href="/privacy" className="text-brand-700 underline">privacy notice</Link>.</span>
        </label>
        {errors.consent && <p className="mt-1 text-xs text-red-600">{errors.consent.message}</p>}
        {serverError && <Alert tone="error" className="mt-4">{serverError}</Alert>}
        <div className="mt-5 flex justify-end">
          <Button type="submit" size="lg" loading={isSubmitting} disabled={!!uploading}>Submit application</Button>
        </div>
      </Card>
    </form>
  );
}
