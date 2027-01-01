import type { Metadata } from "next";
import { BrandGrid } from "@/components/site/brand-grid";
import { FlowHeader } from "@/components/sell/flow-steps";
import { Container } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Sell Your Old Phone — Choose Your Brand",
  description:
    "Sell your used Apple, Samsung, OnePlus, Google, Xiaomi, Vivo, OPPO and more in Bengaluru. Choose your brand to see your phone’s price.",
  alternates: { canonical: "/sell" },
};

export default function SellPage() {
  return (
    <main>
      <FlowHeader step={0} crumbs={[{ label: "Sell Phone" }]} />
      <Container className="py-10 sm:py-14">
        <h1 className="text-3xl font-extrabold sm:text-4xl">Sell your old phone</h1>
        <p className="mt-3 max-w-2xl text-base text-muted sm:text-lg">
          Choose your phone’s brand. Next you’ll pick the model and storage, and see the price you could get.
        </p>
        <div className="mt-8">
          <BrandGrid />
        </div>
      </Container>
    </main>
  );
}
