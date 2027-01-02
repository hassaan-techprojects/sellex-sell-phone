import type { Metadata } from "next";
import Image from "next/image";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { FlowHeader } from "@/components/sell/flow-steps";
import { ModelPicker } from "@/components/sell/model-picker";
import { LinkButton } from "@/components/ui/button";
import { Alert, Container, EmptyState, Skeleton } from "@/components/ui/primitives";
import { getBrandModels, modelImage } from "@/lib/catalogue";
import { BRANDS, brandBySlug } from "@/data/site";

export function generateStaticParams() {
  return BRANDS.map((b) => ({ brand: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/sell/[brand]">): Promise<Metadata> {
  const brand = brandBySlug((await params).brand);
  if (!brand) return {};
  return {
    title: `Sell Old ${brand.name} Phone`,
    description: `Sell your used ${brand.name} phone in Bengaluru. Choose your model, check its condition and see your price with doorstep pickup.`,
    alternates: { canonical: `/sell/${brand.slug}` },
  };
}

export default async function BrandPage({ params }: PageProps<"/sell/[brand]">) {
  const brand = brandBySlug((await params).brand);
  if (!brand) notFound();

  return (
    <main>
      <FlowHeader step={1} crumbs={[{ label: "Sell Phone", href: "/sell" }, { label: brand.name }]} />
      <Container className="py-10 sm:py-14">
        <div className="flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-card border border-line bg-surface p-2">
            <Image src={brand.logo} alt="" width={64} height={40} className="h-8 w-auto object-contain" />
          </span>
          <div>
            <h1 className="text-3xl font-extrabold sm:text-4xl">Sell your old {brand.name} phone</h1>
            <p className="mt-1 text-muted">Select your model to see the storage options and price.</p>
          </div>
        </div>
        <div className="mt-8">
          <Suspense fallback={<ModelsSkeleton />}>
            <Models brandName={brand.name} brandSlug={brand.slug} />
          </Suspense>
        </div>
      </Container>
    </main>
  );
}

async function Models({ brandName, brandSlug }: { brandName: string; brandSlug: string }) {
  let models;
  try {
    models = await getBrandModels(brandName);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Brand models:", (error as Error).message);
    return (
      <Alert tone="danger">
        We couldn’t load the {brandName} models right now. Please refresh the page in a moment.
      </Alert>
    );
  }
  if (models.length === 0) {
    return (
      <EmptyState
        title={`${brandName} models are coming soon`}
        description="We haven’t published any models for this brand yet. Please choose another brand for now."
        action={<LinkButton href="/sell" variant="secondary">Choose another brand</LinkButton>}
      />
    );
  }
  return (
    <ModelPicker
      brandName={brandName}
      brandSlug={brandSlug}
      models={models.map((m) => ({
        id: m.id,
        name: m.name,
        slug: m.slug,
        image: modelImage(m.image_url, brandName, m.name),
        series: m.series,
        storageCount: m.storages.length,
        getUpto: m.get_upto,
      }))}
    />
  );
}

function ModelsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading models">
      <Skeleton className="h-12 w-full max-w-sm" />
      <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-52" />
        ))}
      </div>
    </div>
  );
}
