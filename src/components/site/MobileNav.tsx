"use client";
import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

const NAV = [
  ["/", "Home"], ["/about", "About Us"], ["/academics", "Academics"], ["/admissions", "Admissions"], ["/infrastructure", "Infrastructure"], ["/faculty", "Faculty"],
  ["/gallery", "Gallery"], ["/events", "Events"], ["/announcements", "Announcements"], ["/contact", "Contact Us"],
];

export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <div className="xl:hidden">
      <button onClick={() => setOpen(!open)} className="rounded-lg p-2 text-slate-700 hover:bg-slate-100" aria-expanded={open} aria-label="Menu">
        {open ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full border-b border-slate-200 bg-white shadow-lg">
          <nav className="mx-auto grid max-w-7xl gap-1 px-4 py-3" aria-label="Mobile">
            {NAV.map(([h, l]) => <Link key={h} href={h} onClick={() => setOpen(false)} className="rounded-md px-3 py-2.5 font-medium text-slate-700 hover:bg-slate-100">{l}</Link>)}
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center text-sm">
              <Link href="/login?as=parent" className="rounded-md bg-slate-100 py-2">Parent</Link>
              <Link href="/login?as=student" className="rounded-md bg-slate-100 py-2">Student</Link>
              <Link href="/login?as=staff" className="rounded-md bg-slate-100 py-2">Staff</Link>
            </div>
            <Link href="/admissions/apply" className="mt-2 rounded-lg bg-accent-400 py-3 text-center font-semibold text-brand-900">Apply for Admission</Link>
          </nav>
        </div>
      )}
    </div>
  );
}
