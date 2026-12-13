import type { Metadata } from "next";
import { PageHero } from "@/components/site/SiteChrome";
import { AdmissionForm } from "./AdmissionForm";

export const metadata: Metadata = { title: "Apply for admission" };

export default function Apply() {
  return (
    <>
      <PageHero title="Online admission application" subtitle="Fields marked * are required. Your information is used only to process this application." />
      <div className="mx-auto max-w-4xl px-4 py-10"><AdmissionForm /></div>
    </>
  );
}
