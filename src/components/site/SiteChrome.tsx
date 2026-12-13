import Link from "next/link";
import Image from "next/image";
import { Mail, MapPin, Phone } from "lucide-react";
import { MobileNav } from "./MobileNav";

export const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/academics", label: "Academics" },
  { href: "/admissions", label: "Admissions" },
  { href: "/infrastructure", label: "Infrastructure" },
  { href: "/faculty", label: "Faculty" },
  { href: "/gallery", label: "Gallery" },
  { href: "/events", label: "Events" },
  { href: "/announcements", label: "Notices" },
  { href: "/contact", label: "Contact" },
];

type School = { name: string; logoFileId: string | null; phone: string | null; email: string | null; address: string | null; city: string | null; state: string | null; pincode: string | null; settings: { tagline: string | null; socialLinks: unknown } | null };

export function Logo({ school, light }: { school: Pick<School, "name" | "logoFileId">; light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3">
      {school.logoFileId ? (
        <Image src={`/api/files/public/${school.logoFileId}`} alt="" width={44} height={44} className="size-11 rounded-xl" unoptimized priority />
      ) : (
        <span className="grid size-11 place-items-center rounded-xl bg-brand-700 font-bold text-white">GV</span>
      )}
      <span className={`text-base leading-tight font-bold sm:text-lg ${light ? "text-white" : "text-brand-800"}`}>{school.name}</span>
    </Link>
  );
}

export function SiteHeader({ school }: { school: School }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur">
      <div className="hidden bg-brand-900 text-xs text-brand-100 md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-1.5">
          <span className="flex gap-4">
            {school.phone && <span className="flex items-center gap-1"><Phone className="size-3" /> {school.phone}</span>}
            {school.email && <span className="flex items-center gap-1"><Mail className="size-3" /> {school.email}</span>}
          </span>
          <span className="flex gap-4">
            <Link href="/login?as=parent" className="hover:text-white">Parent Login</Link>
            <Link href="/login?as=student" className="hover:text-white">Student Login</Link>
            <Link href="/login?as=staff" className="hover:text-white">Staff Login</Link>
          </span>
        </div>
      </div>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <Logo school={school} />
        <nav className="hidden items-center gap-1 xl:flex" aria-label="Main">
          {NAV.slice(1).map((n) => (
            <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-700">{n.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/admissions/apply" className="hidden h-10 items-center rounded-lg bg-accent-400 px-4 text-sm font-semibold text-brand-900 shadow-sm hover:bg-accent-500 sm:inline-flex">Apply Now</Link>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ school }: { school: School }) {
  const social = (school.settings?.socialLinks ?? {}) as Record<string, string>;
  return (
    <footer className="bg-brand-900 text-brand-100">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo school={school} light />
          <p className="mt-4 max-w-md text-sm text-brand-200">{school.settings?.tagline}</p>
          <div className="mt-4 flex gap-3 text-sm">
            {Object.entries(social).filter(([, v]) => v).map(([k, v]) => (
              <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="rounded-md bg-white/10 px-3 py-1.5 capitalize hover:bg-white/20">{k}</a>
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-3 font-semibold text-white">Quick links</h3>
          <ul className="grid gap-2 text-sm">
            {NAV.slice(1, 7).map((n) => <li key={n.href}><Link className="hover:text-white" href={n.href}>{n.label}</Link></li>)}
            <li><Link className="hover:text-white" href="/admissions/track">Track application</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-semibold text-white">Contact</h3>
          <p className="flex gap-2 text-sm"><MapPin className="mt-0.5 size-4 shrink-0" /> {[school.address, school.city, school.state, school.pincode].filter(Boolean).join(", ")}</p>
          {school.phone && <p className="mt-2 flex gap-2 text-sm"><Phone className="size-4" /> {school.phone}</p>}
          {school.email && <p className="mt-2 flex gap-2 text-sm"><Mail className="size-4" /> {school.email}</p>}
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-brand-300">
        © {new Date().getFullYear()} {school.name}. All rights reserved. · <Link href="/privacy" className="hover:text-white">Privacy & data protection</Link>
      </div>
    </footer>
  );
}

export function PageHero({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-brand-800 to-brand-600 text-white">
      <div className="absolute -top-24 -right-24 size-96 rounded-full bg-white/5" />
      <div className="relative mx-auto max-w-7xl px-4 py-14 sm:py-20">
        <h1 className="animate-fade-up text-3xl font-bold tracking-tight sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-4 max-w-2xl text-lg text-brand-100 animate-fade-up">{subtitle}</p>}
      </div>
    </section>
  );
}

export function Section({ title, eyebrow, children, className = "", id }: { title?: string; eyebrow?: string; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`mx-auto max-w-7xl px-4 py-14 sm:py-20 ${className}`}>
      {eyebrow && <p className="text-sm font-semibold tracking-wider text-brand-600 uppercase">{eyebrow}</p>}
      {title && <h2 className="mt-1 mb-8 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>}
      {children}
    </section>
  );
}

export function Paragraphs({ text, className = "" }: { text?: string | null; className?: string }) {
  if (!text) return null;
  return <div className={`prose-plain text-slate-600 ${className}`}>{text.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}</div>;
}
