import type { Metadata } from "next";
import { getSite } from "@/server/page-auth";
import { publicAnnouncements } from "@/server/services/announcements";
import { PageHero, Section, Paragraphs } from "@/components/site/SiteChrome";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Announcements" };

export default async function Announcements() {
  const { school } = await getSite();
  const items = await publicAnnouncements(school.id, 50);
  return (
    <>
      <PageHero title="Announcements & notices" />
      <Section>
        {items.length === 0 && <p className="text-slate-500">No announcements yet.</p>}
        <ul className="space-y-4">
          {items.map((a) => (
            <li key={a.id} id={a.id} className="rounded-2xl border border-slate-200 p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase">
                <span className={`rounded-full px-2 py-0.5 ${a.type === "HOLIDAY" ? "bg-emerald-100 text-emerald-800" : a.type === "EMERGENCY" ? "bg-red-100 text-red-800" : "bg-brand-100 text-brand-800"}`}>{a.type.replace("_", " ")}</span>
                <span className="text-slate-500">Published {fmtDate(a.publishedAt)}</span>
                {a.eventDate && <span className="text-slate-500">· Date: {fmtDate(a.eventDate)}{a.eventEndDate && ` – ${fmtDate(a.eventEndDate)}`}</span>}
              </div>
              <h2 className="mt-2 text-lg font-semibold">{a.title}</h2>
              <Paragraphs text={a.body} className="mt-1" />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
