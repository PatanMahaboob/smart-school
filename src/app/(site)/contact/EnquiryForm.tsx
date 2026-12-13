"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { enquirySchema } from "@/lib/schemas";
import { post } from "@/lib/api";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";

type F = z.input<typeof enquirySchema>;

export function EnquiryForm() {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(enquirySchema), defaultValues: { type: "ADMISSION" } });
  const onSubmit = async (v: F) => {
    setErr(null);
    try {
      await post("/api/public/enquiries", v);
      setSent(true);
      reset();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Card className="p-6">
      <h2 className="text-xl font-semibold">Send us an enquiry</h2>
      <p className="mb-4 text-sm text-slate-500">Our front office will call you back within one working day.</p>
      {sent && <Alert tone="success" className="mb-4">Thank you! Your enquiry has been received.</Alert>}
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <input type="text" {...register("website")} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Enquiry type"><Select {...register("type")}><option value="ADMISSION">Admission</option><option value="GENERAL">General</option></Select></Field>
          <Field label="Class interested" error={errors.classInterested?.message}><Input {...register("classInterested")} placeholder="e.g. Class 3" /></Field>
          <Field label="Your name" required error={errors.name?.message}><Input {...register("name")} autoComplete="name" /></Field>
          <Field label="Mobile" required error={errors.phone?.message}><Input {...register("phone")} type="tel" autoComplete="tel" /></Field>
        </div>
        <Field label="Email" error={errors.email?.message}><Input type="email" {...register("email")} autoComplete="email" /></Field>
        <Field label="Message" required error={errors.message?.message}><Textarea {...register("message")} rows={4} /></Field>
        {err && <Alert tone="error">{err}</Alert>}
        <Button type="submit" loading={isSubmitting}>Send enquiry</Button>
      </form>
    </Card>
  );
}
