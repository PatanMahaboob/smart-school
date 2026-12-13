import type { Metadata } from "next";
import { getSite } from "@/server/page-auth";
import { PageHero, Section } from "@/components/site/SiteChrome";
import { EnquiryForm } from "./EnquiryForm";

export const metadata: Metadata = { title: "Contact Us" };

export default async function Contact() {
  const { school, blocks } = await getSite();
  return (
    <>
      <PageHero title="Contact us" subtitle={blocks.contact?.body} />
      <Section>
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="space-y-3">
            <h2 className="text-xl font-semibold">{school.name}</h2>
            <p className="text-slate-600">{[school.address, school.city, school.state, school.pincode].filter(Boolean).join(", ")}</p>
            {school.phone && <p>Phone: <a href={`tel:${school.phone.replace(/\s/g, "")}`} className="text-brand-700">{school.phone}</a></p>}
            {school.email && <p>Email: <a href={`mailto:${school.email}`} className="text-brand-700">{school.email}</a></p>}
            {school.settings?.mapEmbedUrl && <iframe title="Map" src={school.settings.mapEmbedUrl} className="mt-4 h-72 w-full rounded-2xl border-0" loading="lazy" />}
          </div>
          <div id="enquiry"><EnquiryForm /></div>
        </div>
      </Section>
    </>
  );
}
