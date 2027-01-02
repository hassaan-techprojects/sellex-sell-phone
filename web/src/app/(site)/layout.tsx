import { Suspense } from "react";
import { MobileBar } from "@/components/site/mobile-bar";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader, SiteHeaderFallback } from "@/components/site/header";
import { WhatsAppFloat } from "@/components/site/whatsapp-float";

// Public website: header and footer around every customer page.
// The staff admin (src/app/admin) has its own layout.
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-wine-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Skip to content
      </a>
      <Suspense fallback={<SiteHeaderFallback />}>
        <SiteHeader />
      </Suspense>
      <div id="main" className="flex flex-1 flex-col">
        {children}
      </div>
      <SiteFooter />
      <WhatsAppFloat />
      <Suspense>
        <MobileBar />
      </Suspense>
    </>
  );
}
