import { getSite } from "@/server/page-auth";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { school } = await getSite();
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <SiteHeader school={school} />
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter school={school} />
    </div>
  );
}
