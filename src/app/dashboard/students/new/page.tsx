"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { post, ApiError } from "@/lib/api";
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { SectionSelect } from "@/components/app/SectionSelect";
import { BLOOD_GROUPS } from "@/lib/schemas";

type F = {
  firstName: string; lastName: string; dob: string; gender: string; bloodGroup: string; nationality: string; address: string; sectionId: string; rollNo: string;
  parent: { name: string; relation: string; phone: string; whatsappNumber: string; email: string; occupation: string; whatsappOptIn: boolean };
};

export default function NewStudent() {
  const { register, handleSubmit, setValue, watch, setError, formState: { errors, isSubmitting } } = useForm<F>({ defaultValues: { gender: "MALE", nationality: "Indian", parent: { relation: "FATHER", whatsappOptIn: true } } as Partial<F> });
  const [done, setDone] = useState<{ studentId: string; admissionNo: string; activationLink: string | null; parentExisting: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = handleSubmit(async (v) => {
    setErr(null);
    try {
      setDone(await post("/api/students", { ...v, rollNo: v.rollNo || undefined }));
    } catch (e) {
      const fe = (e as ApiError).details as { fieldErrors?: Record<string, string[]> } | undefined;
      if (fe?.fieldErrors) for (const [k, m] of Object.entries(fe.fieldErrors)) setError(k as keyof F, { message: m[0] });
      setErr((e as Error).message);
    }
  });

  if (done) {
    return (
      <>
        <PageHeader title="Student registered" />
        <Alert tone="success" title={`Admission no. ${done.admissionNo}`}>
          {done.parentExisting ? "Linked to the existing parent account (sibling)." : <>A parent portal account was created. If messaging is not configured, share this one-time activation link in person: <code className="break-all">{done.activationLink}</code></>}
        </Alert>
        <div className="mt-4 flex gap-2"><Button href={`/dashboard/students/${done.studentId}`}>Open profile</Button><Button variant="outline" onClick={() => location.reload()}>Register another</Button></div>
      </>
    );
  }
  const e = errors;
  return (
    <>
      <PageHeader title="Register student" description="Walk-in registration. For online applications use Admissions → Enrol." />
      {err && <Alert tone="error" className="mb-4">{err}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Student</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="First name" required error={e.firstName?.message}><Input {...register("firstName", { required: "Required" })} /></Field>
            <Field label="Last name" required error={e.lastName?.message}><Input {...register("lastName", { required: "Required" })} /></Field>
            <Field label="Date of birth" required error={e.dob?.message}><Input type="date" {...register("dob", { required: "Required" })} /></Field>
            <Field label="Gender" required><Select {...register("gender")}><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option></Select></Field>
            <Field label="Blood group"><Select {...register("bloodGroup")}><option value="">—</option>{BLOOD_GROUPS.map((b) => <option key={b}>{b}</option>)}</Select></Field>
            <Field label="Nationality"><Input {...register("nationality")} /></Field>
            <Field label="Section" required error={e.sectionId?.message}><SectionSelect value={watch("sectionId") ?? ""} onChange={(v) => setValue("sectionId", v, { shouldValidate: true })} /></Field>
            <Field label="Roll no" hint="Leave blank to assign the next number"><Input type="number" {...register("rollNo")} /></Field>
            <Field label="Address" className="sm:col-span-2 lg:col-span-3"><Textarea rows={2} {...register("address")} /></Field>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="mb-1 font-semibold">Parent / guardian</h2>
          <p className="mb-4 text-sm text-slate-500">If this mobile number already belongs to a parent, the student is added to that parent&apos;s account.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Name" required error={e.parent?.name?.message}><Input {...register("parent.name", { required: "Required" })} /></Field>
            <Field label="Relation"><Select {...register("parent.relation")}><option value="FATHER">Father</option><option value="MOTHER">Mother</option><option value="GUARDIAN">Guardian</option></Select></Field>
            <Field label="Mobile" required error={e.parent?.phone?.message}><Input inputMode="tel" {...register("parent.phone", { required: "Required" })} /></Field>
            <Field label="WhatsApp number" hint="If different from mobile"><Input inputMode="tel" {...register("parent.whatsappNumber")} /></Field>
            <Field label="Email" error={e.parent?.email?.message}><Input type="email" {...register("parent.email")} /></Field>
            <Field label="Occupation"><Input {...register("parent.occupation")} /></Field>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" {...register("parent.whatsappOptIn")} /> Parent consents to receive school updates on WhatsApp</label>
        </Card>
        <div className="flex justify-end"><Button type="submit" loading={isSubmitting}>Register student</Button></div>
      </form>
    </>
  );
}
