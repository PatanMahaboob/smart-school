import type { Metadata } from "next";
import Image from "next/image";
import { getSite } from "@/server/page-auth";
import { PageHero, Section, Paragraphs } from "@/components/site/SiteChrome";
import { BlockIcon } from "@/components/site/icons";

export const metadata: Metadata = { title: "Infrastructure" };
type Item = { title: string; text?: string; icon?: string };

export default async function Infrastructure() {
  const { blocks, gallery } = await getSite();
  const items = (blocks.facilities?.items as Item[] | null) ?? [];
  const campus = gallery.filter((g) => g.album === "Campus");
  return (
    <>
      <PageHero title={blocks.infrastructure?.title ?? "Infrastructure"} />
      <Section>
        <Paragraphs text={blocks.infrastructure?.body} className="max-w-3xl text-lg" />
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((f) => (
            <div key={f.title} className="rounded-2xl border border-slate-200 p-6"><BlockIcon name={f.icon} className="size-8 text-brand-600" /><h2 className="mt-3 font-semibold">{f.title}</h2><p className="mt-1 text-sm text-slate-600">{f.text}</p></div>
          ))}
        </div>
        {campus.length > 0 && (
          <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-3">
            {campus.map((g) => <Image key={g.id} src={`/api/files/public/${g.fileId}`} alt={g.caption ?? ""} width={600} height={400} unoptimized loading="lazy" className="aspect-[3/2] rounded-xl object-cover" />)}
          </div>
        )}
      </Section>
    </>
  );
}
