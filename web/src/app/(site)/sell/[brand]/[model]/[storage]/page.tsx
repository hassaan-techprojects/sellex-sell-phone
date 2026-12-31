import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { FlowHeader } from "@/components/sell/flow-steps";
import { PhoneImage } from "@/components/sell/phone-image";
import { PricePanel } from "@/components/sell/price-panel";
import { Alert, Container, Skeleton } from "@/components/ui/primitives";
import { getModelBySlug, modelImage, slugify } from "@/lib/catalogue";
import { brandBySlug } from "@/data/site";

type Params = { brand: string; model: string; storage: string };

async function resolve(params: Promise<Params>) {
  const p = await params;
  const brand = brandBySlug(p.brand);
  if (!brand) return null;
  const model = await getModelBySlug(brand.name, p.model);
  const storage = model?.storages.find((s) => slugify(s) === p.storage);
  return model && storage ? { brand, model, storage } : null;
}

export async function generateMetadata({ params }: PageProps<"/sell/[brand]/[model]/[storage]">): Promise<Metadata> {
  let found = null;
  try {
    found = await resolve(params);
  } catch (error) {
    unstable_rethrow(error);
  }
  if (!found) return {};
  const { brand, model, storage } = found;
  return {
    title: `Sell ${model.name} ${storage}`,
    description: `See the price for your used ${model.name} (${storage}) and book a doorstep pickup in Bengaluru.`,
    alternates: { canonical: `/sell/${brand.slug}/${model.slug}/${slugify(storage)}` },
  };
}

export default function StoragePage({ params }: PageProps<"/sell/[brand]/[model]/[storage]">) {
  return (
    <main>
      <Suspense fallback={<PriceSkeleton />}>
        <PriceView params={params} />
      </Suspense>
    </main>
  );
}

async function PriceView({ params }: { params: Promise<Params> }) {
  let found;
  try {
    found = await resolve(params);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Price page:", (error as Error).message);
    return (
      <Container className="py-14">
        <Alert tone="danger">We couldn’t load this phone right now. Please refresh the page in a moment.</Alert>
      </Container>
    );
  }
  if (!found) notFound();
  const { brand, model, storage } = found;

  return (
    <>
      <FlowHeader
        step={3}
        crumbs={[
          { label: "Sell Phone", href: "/sell" },
          { label: brand.name, href: `/sell/${brand.slug}` },
          { label: model.name, href: `/sell/${brand.slug}/${model.slug}` },
          { label: storage },
        ]}
      />
      <Container className="grid gap-10 py-10 sm:py-14 md:grid-cols-[0.8fr_1.2fr] md:items-start">
        <div className="rounded-card border border-line bg-canvas p-8 md:sticky md:top-24">
          <PhoneImage src={modelImage(model.image_url, brand.name, model.name)} alt={model.name} className="mx-auto h-56 w-full" />
          <p className="mt-6 text-center text-sm font-semibold text-wine-600">{brand.name}</p>
          <h1 className="mt-1 text-center text-2xl font-extrabold">
            {model.name} <span className="text-muted">({storage})</span>
          </h1>
        </div>
        <PricePanel brand={brand.name} model={model.name} storage={storage} />
      </Container>
    </>
  );
}

function PriceSkeleton() {
  return (
    <Container className="grid gap-10 py-14 md:grid-cols-[0.8fr_1.2fr]" aria-busy="true" aria-label="Loading price">
      <Skeleton className="h-80" />
      <div className="space-y-4">
        <Skeleton className="h-44" />
        <Skeleton className="h-12" />
      </div>
    </Container>
  );
}
