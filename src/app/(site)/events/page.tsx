import type { Metadata } from "next";
import { getSite } from "@/server/page-auth";
import { PageHero, Section } from "@/components/site/SiteChrome";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Events" };

type Ev = { id: string; title: string; description: string; startsAt: Date; location: string | null };
function List({ items }: { items: Ev[] }) {
  if (!items.length) return <p className="text-slate-500">Nothing to show.</p>;
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {items.map((e) => (
        <li key={e.id} className="rounded-2xl border border-slate-200 p-5">
          <p className="text-sm font-semibold text-brand-600">{fmtDate(e.startsAt, { weekday: "short", day: "2-digit", month: "long", year: "numeric" })}{e.location && ` · ${e.location}`}</p>
          <h3 className="mt-1 text-lg font-semibold">{e.title}</h3>
          <p className="mt-1 text-slate-600">{e.description}</p>
        </li>
      ))}
    </ul>
  );
}

export default async function Events() {
  const { upcomingEvents, pastEvents } = await getSite();
  return (
    <>
      <PageHero title="Events" />
      <Section title="Upcoming"><List items={upcomingEvents} /></Section>
      <Section title="Past events" className="!pt-0"><List items={pastEvents.slice(0, 10)} /></Section>
    </>
  );
}
