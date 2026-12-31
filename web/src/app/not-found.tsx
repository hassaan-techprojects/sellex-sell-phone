import { Suspense } from "react";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader, SiteHeaderFallback } from "@/components/site/header";
import { NotFoundBody } from "@/components/site/not-found-body";

export default function NotFound() {
  return (
    <>
      <Suspense fallback={<SiteHeaderFallback />}>
        <SiteHeader />
      </Suspense>
      <main id="main" className="flex flex-1">
        <NotFoundBody />
      </main>
      <SiteFooter />
    </>
  );
}
