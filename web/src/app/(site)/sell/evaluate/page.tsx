import type { Metadata } from "next";
import { Suspense } from "react";
import { EvaluateClient } from "@/components/sell/evaluate-client";
import { FlowHeader } from "@/components/sell/flow-steps";
import { Container, Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Check Your Phone’s Condition",
  robots: { index: false, follow: false },
};

export default function EvaluatePage() {
  return (
    <main>
      <FlowHeader step={4} crumbs={[{ label: "Sell Phone", href: "/sell" }, { label: "Condition check" }]} />
      <Container className="py-10 sm:py-14">
        <Suspense fallback={<Skeleton className="h-96" />}>
          <EvaluateClient />
        </Suspense>
      </Container>
    </main>
  );
}
