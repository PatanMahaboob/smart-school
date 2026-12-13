import type { Metadata } from "next";
import { getSite } from "@/server/page-auth";
import { PageHero, Section } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "Faculty" };

export default async function Faculty() {
  const { faculty } = await getSite();
  return (
    <>
      <PageHero title="Our faculty" subtitle="Experienced, caring educators who bring learning to life." />
      <Section>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {faculty.map((f) => (
            <article key={f.id} className="flex gap-4 rounded-2xl border border-slate-200 p-5">
              <div className="grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-100 to-brand-200 text-lg font-bold text-brand-700">
                {f.name.split(" ").filter((w) => !w.endsWith(".")).map((w) => w[0]).slice(0, 2).join("")}
              </div>
              <div>
                <h2 className="font-semibold">{f.name}</h2>
                <p className="text-sm text-brand-700">{f.designation} · {f.specialization}</p>
                <p className="mt-1 text-xs text-slate-500">{f.qualifications}</p>
                {f.bio && <p className="mt-2 text-sm text-slate-600">{f.bio}</p>}
              </div>
            </article>
          ))}
        </div>
      </Section>
    </>
  );
}
