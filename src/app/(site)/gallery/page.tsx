import type { Metadata } from "next";
import Image from "next/image";
import { getSite } from "@/server/page-auth";
import { PageHero, Section } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "Gallery" };

export default async function Gallery() {
  const { gallery } = await getSite();
  const albums = [...new Set(gallery.map((g) => g.album))];
  return (
    <>
      <PageHero title="Photo gallery" />
      {albums.map((a) => (
        <Section key={a} title={a} className="!py-8">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {gallery.filter((g) => g.album === a).map((g) => (
              <figure key={g.id}>
                <Image src={`/api/files/public/${g.fileId}`} alt={g.caption ?? ""} width={600} height={400} unoptimized loading="lazy" className="aspect-[3/2] w-full rounded-xl object-cover" />
                {g.caption && <figcaption className="mt-1 text-sm text-slate-600">{g.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </Section>
      ))}
      {gallery.length === 0 && <Section><p className="text-slate-500">Photos coming soon.</p></Section>}
    </>
  );
}
