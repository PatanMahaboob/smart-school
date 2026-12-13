import type { Metadata } from "next";
import { getSite } from "@/server/page-auth";
import { PageHero, Section, Paragraphs } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "About Us" };

export default async function About() {
  const { blocks, school } = await getSite();
  return (
    <>
      <PageHero title={blocks.about?.title ?? "About us"} subtitle={school.settings?.tagline} />
      <Section>
        <div className="grid gap-10 lg:grid-cols-3">
          <Paragraphs text={blocks.about?.body} className="text-lg lg:col-span-2" />
          <aside className="space-y-4">
            {[blocks.vision, blocks.mission].filter(Boolean).map((b) => (
              <div key={b!.key} className="rounded-2xl bg-brand-50 p-5"><h2 className="font-semibold text-brand-800">{b!.title}</h2><p className="mt-1 text-slate-700">{b!.body}</p></div>
            ))}
          </aside>
        </div>
      </Section>
      {blocks.principal && (
        <div className="bg-slate-50">
          <Section title={blocks.principal.title ?? "Principal's message"}>
            <blockquote className="max-w-3xl text-lg text-slate-700 italic">{blocks.principal.body}</blockquote>
            <p className="mt-4 font-semibold text-brand-800">{blocks.principal.subtitle}</p>
          </Section>
        </div>
      )}
    </>
  );
}
