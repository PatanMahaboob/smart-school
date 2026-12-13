import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, FileText, Search, Send } from "lucide-react";
import { getSite } from "@/server/page-auth";
import { PageHero, Section, Paragraphs } from "@/components/site/SiteChrome";
import { ADMISSION_DOC_TYPES } from "@/lib/schemas";

export const metadata: Metadata = { title: "Admissions" };

export default async function Admissions() {
  const { blocks } = await getSite();
  const steps = [
    [FileText, "Fill the online form", "Student, parent and address details — takes about 10 minutes."],
    [Send, "Upload documents & submit", "You'll instantly receive an application number by WhatsApp / email."],
    [Search, "Track your application", "See status changes and document requests online, anytime."],
    [CheckCircle2, "Interaction & enrolment", "Approved applicants are enrolled and get parent-portal access."],
  ] as const;
  return (
    <>
      <PageHero title={blocks.admissions?.title ?? "Admissions"} subtitle="Simple, transparent and fully online." />
      <Section>
        <div className="grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Paragraphs text={blocks.admissions?.body} className="text-lg" />
            <ol className="mt-8 grid gap-4 sm:grid-cols-2">
              {steps.map(([Icon, t, d], i) => (
                <li key={t} className="rounded-2xl border border-slate-200 p-5">
                  <Icon className="size-7 text-brand-600" aria-hidden />
                  <p className="mt-3 font-semibold">{i + 1}. {t}</p>
                  <p className="mt-1 text-sm text-slate-600">{d}</p>
                </li>
              ))}
            </ol>
          </div>
          <aside className="h-fit rounded-2xl bg-brand-50 p-6">
            <h2 className="font-semibold text-brand-900">Documents required</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {Object.values(ADMISSION_DOC_TYPES).map((d) => <li key={d.label} className="flex justify-between gap-2"><span>{d.label}</span><span className={d.required ? "font-medium text-red-700" : "text-slate-500"}>{d.required ? "Required" : "If available"}</span></li>)}
            </ul>
            <p className="mt-3 text-xs text-slate-500">PDF, JPG, PNG or WEBP, up to 5 MB each.</p>
            <div className="mt-6 grid gap-2">
              <Link href="/admissions/apply" className="inline-flex h-11 items-center justify-center rounded-lg bg-brand-700 font-semibold text-white hover:bg-brand-800">Apply online</Link>
              <Link href="/admissions/track" className="inline-flex h-11 items-center justify-center rounded-lg border border-brand-200 bg-white font-semibold text-brand-800 hover:bg-brand-50">Track application</Link>
            </div>
          </aside>
        </div>
      </Section>
    </>
  );
}
