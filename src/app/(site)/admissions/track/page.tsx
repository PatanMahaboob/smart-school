import type { Metadata } from "next";
import { PageHero } from "@/components/site/SiteChrome";
import { Suspense } from "react";
import { TrackForm } from "./TrackForm";

export const metadata: Metadata = { title: "Track application" };

export default function Track() {
  return (
    <>
      <PageHero title="Track your application" subtitle="Enter your application number and the mobile number used while applying." />
      <div className="mx-auto max-w-2xl px-4 py-10"><Suspense><TrackForm /></Suspense></div>
    </>
  );
}
