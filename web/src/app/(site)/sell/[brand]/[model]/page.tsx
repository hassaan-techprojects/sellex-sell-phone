import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { FlowHeader } from "@/components/sell/flow-steps";
import { PhoneImage } from "@/components/sell/phone-image";
import { LinkButton } from "@/components/ui/button";
import { Alert, Container, EmptyState, Skeleton } from "@/components/ui/primitives";
import { getModelBySlug, modelImage, slugify } from "@/lib/catalogue";
import { brandBySlug } from "@/data/site";

export async function generateMetadata({ params }: PageProps<"/sell/[brand]/[model]">): Promise<Metadata> {
  const { brand: brandSlug, model: modelSlug } = await params;
  const brand = brandBySlug(brandSlug);
  if (!brand) return {};
  let model = null;
  try {
    model = await getModelBySlug(brand.name, modelSlug);
  } catch (error) {
    unstable_rethrow(error);
  }
  if (!model) return { title: `Sell Old ${brand.name} Phone` };
  return {
    title: `Sell ${model.name}`,
    description: `Sell your used ${model.name} in Bengaluru. Choose your storage variant, check the condition and see your price.`,
    alternates: { canonical: `/sell/${brand.slug}/${model.slug}` },
  };
}

// Params are read inside Suspense so the page shell can be served instantly.
export default function ModelPage({ params }: PageProps<"/sell/[brand]/[model]">) {
  return (
    <main>
      <Suspense fallback={<VariantSkeleton />}>
        <VariantChooser params={params} />
      </Suspense>
    </main>
  );
}

async function VariantChooser({ params }: { params: Promise<{ brand: string; model: string }> }) {
  const { brand: brandSlug, model: modelSlug } = await params;
  const brand = brandBySlug(brandSlug);
  if (!brand) notFound();

  let model;
  try {
    model = await getModelBySlug(brand.name, modelSlug);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Model page:", (error as Error).message);
    return (
      <Container className="py-14">
        <Alert tone="danger">We couldn’t load this phone right now. Please refresh the page in a moment.</Alert>
      </Container>
    );
  }
  if (!model) notFound();

  return (
    <>
      <FlowHeader
        step={2}
        crumbs={[
          { label: "Sell Phone", href: "/sell" },
          { label: brand.name, href: `/sell/${brand.slug}` },
          { label: model.name },
        ]}
      />
      <Container className="grid gap-10 py-10 sm:py-14 md:grid-cols-[0.8fr_1.2fr] md:items-start">
        <div className="rounded-card border border-line bg-canvas p-8 md:sticky md:top-24">
          <PhoneImage src={modelImage(model.image_url, brand.name, model.name)} alt={model.name} className="mx-auto h-64 w-full" />
        </div>
        <div>
          <p className="text-sm font-semibold text-wine-600">{brand.name}</p>
          <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">Sell {model.name}</h1>
          <h2 className="mt-8 text-lg font-bold">Choose the storage variant</h2>
          <p className="mt-1 text-sm text-muted">You can find this in Settings → General → About (iPhone) or Settings → About phone (Android).</p>
          {model.storages.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="No storage variants published yet"
                description="This model isn’t ready for selling yet. Please check back soon or choose another model."
                action={<LinkButton href={`/sell/${brand.slug}`} variant="secondary">Choose another model</LinkButton>}
              />
            </div>
          ) : (
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {model.storages.map((storage) => (
                <li key={storage}>
                  <Link
                    href={`/sell/${brand.slug}/${model.slug}/${slugify(storage)}`}
                    className="flex min-h-16 items-center justify-center rounded-control border border-line bg-surface px-4 text-base font-bold text-ink transition-[border-color,background-color,box-shadow] hover:border-wine-600 hover:bg-wine-50 hover:shadow-[0_0_0_1px_var(--color-wine-600)]"
                  >
                    {storage}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Container>
    </>
  );
}

function VariantSkeleton() {
  return (
    <Container className="grid gap-10 py-14 md:grid-cols-[0.8fr_1.2fr]" aria-busy="true" aria-label="Loading phone">
      <Skeleton className="h-80" />
      <div className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-6 w-1/2" />
        <div className="grid grid-cols-3 gap-3 pt-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      </div>
    </Container>
  );
}
