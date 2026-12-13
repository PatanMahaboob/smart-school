import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { ArrowRight, CalendarDays, Megaphone, Quote, Users, GraduationCap, School, Trophy } from "lucide-react";
import { getSite } from "@/server/page-auth";
import { publicAnnouncements } from "@/server/services/announcements";
import { Section, Paragraphs } from "@/components/site/SiteChrome";
import { BlockIcon } from "@/components/site/icons";
import { fmtDate } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const { school, blocks } = await getSite();
  return { title: { absolute: school.name }, description: blocks.hero?.subtitle ?? school.settings?.tagline ?? undefined, openGraph: { title: school.name, type: "website" } };
}

type Item = { title: string; text?: string; icon?: string };

export default async function Home() {
  const site = await getSite();
  const { school, blocks, gallery, upcomingEvents, testimonials, faculty } = site;
  const notices = await publicAnnouncements(school.id, 5);
  const hero = blocks.hero;
  const programs = (blocks.academics?.items as Item[] | null) ?? [];
  const facilities = (blocks.facilities?.items as Item[] | null) ?? [];
  const achievements = (blocks.achievements?.items as Item[] | null) ?? [];
  const social = (school.settings?.socialLinks ?? {}) as Record<string, string>;

  return (
    <>
      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-brand-900">
        {hero?.imageFileId && (
          <Image src={`/api/files/public/${hero.imageFileId}`} alt="" fill priority unoptimized className="-z-10 object-cover opacity-40" />
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-brand-900 via-brand-900/85 to-brand-800/40" />
        <div className="mx-auto max-w-7xl px-4 py-20 sm:py-28 lg:py-36">
          <p className="inline-flex animate-fade-up items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm text-brand-100 ring-1 ring-white/20">
            <span className="size-2 rounded-full bg-accent-400" /> Admissions open for 2027-28
          </p>
          <h1 className="mt-5 max-w-3xl animate-fade-up text-4xl leading-tight font-bold tracking-tight text-white sm:text-6xl">{hero?.title ?? school.name}</h1>
          <p className="mt-5 max-w-2xl animate-fade-up text-lg text-brand-100">{hero?.subtitle ?? school.settings?.tagline}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/admissions/apply" className="inline-flex h-12 items-center gap-2 rounded-lg bg-accent-400 px-6 font-semibold text-brand-900 shadow-lg hover:bg-accent-500">
              Apply for Admission <ArrowRight className="size-4" />
            </Link>
            <Link href="/contact#enquiry" className="inline-flex h-12 items-center rounded-lg bg-white/10 px-6 font-semibold text-white ring-1 ring-white/30 hover:bg-white/20">Admission Enquiry</Link>
            <Link href="/admissions/track" className="inline-flex h-12 items-center rounded-lg px-4 font-medium text-brand-100 hover:text-white">Track application →</Link>
          </div>
        </div>
      </section>

      {/* Quick stats */}
      <div className="relative z-10 mx-auto -mt-10 max-w-6xl px-4">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-slate-200 shadow-xl sm:grid-cols-4">
          {[
            [Users, "1,200+", "Students"], [GraduationCap, `${Math.max(faculty.length, 60)}+`, "Qualified teachers"], [School, "LKG – 10", "Classes offered"], [Trophy, "100%", "Board results"],
          ].map(([I, v, l]) => {
            const Icon = I as typeof Users;
            return (
              <div key={l as string} className="flex items-center gap-3 bg-white p-5">
                <Icon className="size-8 text-brand-600" aria-hidden />
                <div><p className="text-xl font-bold text-slate-900">{v as string}</p><p className="text-xs text-slate-500">{l as string}</p></div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Welcome + principal */}
      <Section eyebrow="Welcome" title={blocks.welcome?.title ?? `Welcome to ${school.name}`}>
        <div className="grid gap-10 lg:grid-cols-5">
          <Paragraphs text={blocks.welcome?.body} className="text-lg lg:col-span-3" />
          {blocks.principal && (
            <figure className="rounded-2xl bg-brand-50 p-6 lg:col-span-2">
              <Quote className="size-8 text-brand-300" aria-hidden />
              <blockquote className="mt-2 text-slate-700 italic">{blocks.principal.body}</blockquote>
              <figcaption className="mt-4 font-semibold text-brand-800">{blocks.principal.subtitle ?? school.settings?.principalName}</figcaption>
            </figure>
          )}
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {[blocks.vision, blocks.mission].filter(Boolean).map((b) => (
            <div key={b!.key} className="rounded-2xl border border-slate-200 p-6">
              <h3 className="text-lg font-semibold text-brand-800">{b!.title}</h3>
              <p className="mt-2 text-slate-600">{b!.body}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Programs */}
      {programs.length > 0 && (
        <div className="bg-slate-50">
          <Section eyebrow="Academics" title="Programmes & classes offered">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {programs.map((p) => (
                <div key={p.title} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-1 hover:shadow-md">
                  <BlockIcon name={p.icon} className="size-9 text-brand-600" />
                  <h3 className="mt-4 font-semibold text-slate-900">{p.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{p.text}</p>
                </div>
              ))}
            </div>
          </Section>
        </div>
      )}

      {/* Facilities */}
      {facilities.length > 0 && (
        <Section eyebrow="Campus" title="Laboratories, library, sports & transport">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {facilities.map((f) => (
              <div key={f.title} className="flex gap-4 rounded-2xl border border-slate-200 p-5">
                <div className="h-fit rounded-xl bg-brand-50 p-3"><BlockIcon name={f.icon} className="size-6 text-brand-700" /></div>
                <div><h3 className="font-semibold">{f.title}</h3><p className="mt-1 text-sm text-slate-600">{f.text}</p></div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Notices + events */}
      <div className="bg-slate-50">
        <Section>
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-2xl font-bold"><Megaphone className="size-6 text-brand-600" /> Latest announcements</h2>
                <Link href="/announcements" className="text-sm font-medium text-brand-700 hover:underline">View all</Link>
              </div>
              <ul className="space-y-3">
                {notices.length === 0 && <li className="text-slate-500">No announcements right now.</li>}
                {notices.map((n) => (
                  <li key={n.id} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                    <p className="text-xs font-semibold text-brand-600 uppercase">{n.type.replace("_", " ")} · {fmtDate(n.publishedAt)}</p>
                    <p className="mt-1 font-semibold text-slate-900">{n.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">{n.body}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-2xl font-bold"><CalendarDays className="size-6 text-brand-600" /> Upcoming events</h2>
                <Link href="/events" className="text-sm font-medium text-brand-700 hover:underline">All events</Link>
              </div>
              <ul className="space-y-3">
                {upcomingEvents.length === 0 && <li className="text-slate-500">No upcoming events.</li>}
                {upcomingEvents.slice(0, 4).map((e) => (
                  <li key={e.id} className="flex gap-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                    <div className="w-16 shrink-0 rounded-lg bg-brand-700 py-2 text-center text-white">
                      <p className="text-xl leading-none font-bold">{new Date(e.startsAt).getUTCDate()}</p>
                      <p className="text-xs uppercase">{new Date(e.startsAt).toLocaleString("en-IN", { month: "short", timeZone: "UTC" })}</p>
                    </div>
                    <div><p className="font-semibold">{e.title}</p><p className="text-sm text-slate-600">{e.location}</p></div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Section>
      </div>

      {/* Faculty */}
      {faculty.length > 0 && (
        <Section eyebrow="Our team" title="Meet our faculty">
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
            {faculty.slice(0, 6).map((f) => (
              <div key={f.id} className="text-center">
                <div className="mx-auto grid size-20 place-items-center rounded-full bg-gradient-to-br from-brand-100 to-brand-200 text-xl font-bold text-brand-700">
                  {f.name.split(" ").filter((w) => !w.endsWith(".")).map((w) => w[0]).slice(0, 2).join("")}
                </div>
                <p className="mt-3 text-sm font-semibold">{f.name}</p>
                <p className="text-xs text-slate-500">{f.specialization}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center"><Link href="/faculty" className="font-medium text-brand-700 hover:underline">Meet the full team →</Link></div>
        </Section>
      )}

      {/* Achievements */}
      {achievements.length > 0 && (
        <section className="bg-gradient-to-br from-brand-800 to-brand-700 text-white">
          <div className="mx-auto max-w-7xl px-4 py-14">
            <h2 className="mb-8 text-2xl font-bold sm:text-3xl">Achievements</h2>
            <div className="grid gap-6 md:grid-cols-3">
              {achievements.map((a) => (
                <div key={a.title} className="rounded-2xl bg-white/10 p-6 ring-1 ring-white/20">
                  <BlockIcon name={a.icon} className="size-8 text-accent-400" />
                  <h3 className="mt-3 text-lg font-semibold">{a.title}</h3>
                  <p className="mt-1 text-sm text-brand-100">{a.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Gallery */}
      {gallery.length > 0 && (
        <Section eyebrow="Gallery" title="Life at school">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {gallery.slice(0, 8).map((g, i) => (
              <div key={g.id} className={`relative overflow-hidden rounded-xl bg-slate-100 ${i === 0 ? "md:col-span-2 md:row-span-2" : ""}`}>
                <Image src={`/api/files/public/${g.fileId}`} alt={g.caption ?? "School photo"} width={600} height={400} unoptimized loading="lazy" className="aspect-[3/2] h-full w-full object-cover transition duration-500 hover:scale-105" />
              </div>
            ))}
          </div>
          <div className="mt-6 text-center"><Link href="/gallery" className="font-medium text-brand-700 hover:underline">Open gallery →</Link></div>
        </Section>
      )}

      {/* Testimonials */}
      {testimonials.length > 0 && (
        <div className="bg-slate-50">
          <Section eyebrow="Testimonials" title="What parents & alumni say">
            <div className="grid gap-6 md:grid-cols-3">
              {testimonials.map((t) => (
                <figure key={t.id} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                  <Quote className="size-6 text-accent-500" aria-hidden />
                  <blockquote className="mt-3 text-slate-700">{t.quote}</blockquote>
                  <figcaption className="mt-4"><p className="font-semibold">{t.author}</p><p className="text-sm text-slate-500">{t.role}</p></figcaption>
                </figure>
              ))}
            </div>
          </Section>
        </div>
      )}

      {/* Contact + map */}
      <Section eyebrow="Visit us" title="Contact & location">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-3 text-slate-700">
            <p className="text-lg font-semibold">{school.name}</p>
            <p>{[school.address, school.city, school.state, school.pincode].filter(Boolean).join(", ")}</p>
            {school.phone && <p>Phone: <a className="text-brand-700" href={`tel:${school.phone.replace(/\s/g, "")}`}>{school.phone}</a></p>}
            {school.email && <p>Email: <a className="text-brand-700" href={`mailto:${school.email}`}>{school.email}</a></p>}
            <p className="text-sm text-slate-500">{blocks.contact?.body}</p>
            <div className="flex gap-2 pt-2">
              {Object.entries(social).filter(([, v]) => v).map(([k, v]) => <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="rounded-md bg-slate-100 px-3 py-1.5 text-sm capitalize hover:bg-slate-200">{k}</a>)}
            </div>
            <div className="flex flex-wrap gap-3 pt-4">
              <Link href="/admissions/apply" className="inline-flex h-11 items-center rounded-lg bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800">Apply online</Link>
              <Link href="/contact#enquiry" className="inline-flex h-11 items-center rounded-lg border border-slate-300 px-5 font-semibold hover:bg-slate-50">Send an enquiry</Link>
            </div>
          </div>
          {school.settings?.mapEmbedUrl && (
            <iframe title="School location map" src={school.settings.mapEmbedUrl} className="h-80 w-full rounded-2xl border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          )}
        </div>
      </Section>
    </>
  );
}
