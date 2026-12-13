import type { Metadata } from "next";
import { getSite } from "@/server/page-auth";
import { PageHero, Section, Paragraphs } from "@/components/site/SiteChrome";
import { BlockIcon } from "@/components/site/icons";

export const metadata: Metadata = { title: "Academics" };
type Item = { title: string; text?: string; icon?: string };

export default async function Academics() {
  const { blocks } = await getSite();
  const items = (blocks.academics?.items as Item[] | null) ?? [];
  const ach = (blocks.achievements?.items as Item[] | null) ?? [];
  return (
    <>
      <PageHero title={blocks.academics?.title ?? "Academics"} subtitle={blocks.academics?.body} />
      <Section title="Programmes">
        <div className="grid gap-6 md:grid-cols-2">
          {items.map((p) => (
            <div key={p.title} className="flex gap-4 rounded-2xl border border-slate-200 p-6">
              <BlockIcon name={p.icon} className="size-10 shrink-0 text-brand-600" />
              <div><h2 className="text-lg font-semibold">{p.title}</h2><p className="mt-1 text-slate-600">{p.text}</p></div>
            </div>
          ))}
        </div>
      </Section>
      {ach.length > 0 && (
        <div className="bg-slate-50">
          <Section title="Achievements">
            <div className="grid gap-6 md:grid-cols-3">{ach.map((a) => <div key={a.title} className="rounded-2xl bg-white p-6 ring-1 ring-slate-200"><BlockIcon name={a.icon} className="size-7 text-accent-500" /><h3 className="mt-2 font-semibold">{a.title}</h3><Paragraphs text={a.text} className="mt-1 text-sm" /></div>)}</div>
          </Section>
        </div>
      )}
    </>
  );
}
