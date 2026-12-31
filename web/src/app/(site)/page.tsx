import Image from "next/image";
import Link from "next/link";
import { BannerCarousel } from "@/components/home/banner-carousel";
import { HowItWorks } from "@/components/home/how-it-works";
import { PickupChecker } from "@/components/home/pickup-checker";
import { PriceChecker } from "@/components/home/price-checker";
import { FaqList } from "@/components/site/faq";
import { LinkButton } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { BENEFITS, BRANDS, FAQS, SITE } from "@/data/site";

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE.url}/#organization`,
      name: "SellEx",
      url: SITE.url,
      logo: `${SITE.url}/images/logo.jpg`,
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ],
};

const sectionPad = "py-16 sm:py-20 lg:py-[clamp(1.25rem,4svh,3rem)]";
const sectionTitle = "text-[clamp(2rem,5vw,3rem)] font-extrabold leading-tight lg:text-[clamp(2rem,6svh,3rem)]";


export default function Home() {
  const [pickup, price, support] = BENEFITS;

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* First screen: auto-sliding banners across the full width. */}
      <section className="bg-canvas">
        <Container className="py-5 sm:py-8 lg:h-[calc(100svh-4rem)] lg:py-[clamp(1rem,3svh,2rem)]">
          <div className="animate-rise h-[26rem] min-w-0 sm:h-[24rem] lg:h-full">
            <BannerCarousel />
          </div>
        </Container>
      </section>

      {/* Live price check, right under the banners. */}
      <section id="check-price" className={`screen-fit scroll-mt-16 bg-canvas ${sectionPad}`}>
        <Container>
          <div className="mx-auto h-[34rem] max-w-4xl lg:h-[clamp(26rem,calc(100svh-10rem),36rem)]">
            <PriceChecker />
          </div>
        </Container>
      </section>

      {/* How selling works: interactive steps. */}
      <section id="how-it-works" className={`screen-fit scroll-mt-16 bg-canvas ${sectionPad}`}>
        <Container>
          <h2 className={`max-w-xl ${sectionTitle}`}>Selling takes three steps</h2>
          <p className="mt-3 max-w-xl text-muted lg:mt-[1.5svh]">Pick a step to see what it looks like.</p>
          <div className="mt-8 lg:mt-[4svh]">
            <HowItWorks />
          </div>
        </Container>
      </section>

      {/* Why SellEx: one large photo, one price-tag card, one support card. */}
      <section className={`screen-fit bg-surface ${sectionPad}`}>
        <Container>
          <h2 className={sectionTitle}>Why sell with SellEx</h2>
          <div className="mt-8 grid gap-4 lg:mt-[4svh] lg:h-[clamp(24rem,calc(100svh-4rem-8svh-6svh-4rem),38rem)] lg:grid-cols-12 lg:grid-rows-2">
            <article className="relative min-h-80 overflow-hidden rounded-[2rem] bg-wine-900 lg:col-span-5 lg:row-span-2 lg:min-h-0">
              <Image src={pickup.image} alt="" fill sizes="(min-width: 1024px) 40vw, 100vw" className="object-cover object-top" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-wine-950 via-wine-950/85 to-transparent p-6 pt-20 text-white">
                <h3 className="text-2xl font-bold text-white">{pickup.title}</h3>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/80">{pickup.body}</p>
              </div>
            </article>

            <article className="grid overflow-hidden rounded-[1.25rem] bg-tag sm:grid-cols-[1fr_40%] lg:col-span-7">
              <div className="p-6 lg:p-[clamp(1.25rem,3svh,1.75rem)]">
                <h3 className="text-2xl font-bold">{price.title}</h3>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink/75">{price.body}</p>
              </div>
              <div className="relative min-h-48 lg:min-h-0">
                <Image src={price.image} alt="" fill sizes="(min-width: 1024px) 25vw, 100vw" className="object-cover object-top" />
              </div>
            </article>

            <article className="grid overflow-hidden rounded-[1.25rem] bg-blush sm:grid-cols-[38%_1fr] lg:col-span-4">
              <div className="relative min-h-48 lg:min-h-0">
                <Image src={support.image} alt="" fill sizes="(min-width: 1024px) 15vw, 100vw" className="object-cover object-top" />
              </div>
              <div className="p-5">
                <h3 className="text-xl font-bold">{support.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{support.body}</p>
              </div>
            </article>

            <Link
              href="#check-price"
              className="group flex flex-col justify-between rounded-[1.25rem] bg-night p-6 text-white transition-colors hover:bg-wine-950 lg:col-span-3"
            >
              <span className="font-display text-2xl font-bold leading-tight">See what your phone is worth</span>
              <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-tag px-4 py-2 text-sm font-semibold text-ink transition-transform group-hover:translate-x-1">
                See my top price
              </span>
            </Link>
          </div>
        </Container>
      </section>

      {/* Pickup coverage and brands. */}
      <section id="pickup" className={`screen-fit scroll-mt-16 bg-blush ${sectionPad}`}>
        <Container className="grid gap-12 lg:grid-cols-[minmax(0,26rem)_1fr] lg:items-center lg:gap-16">
          <div>
            <h2 className={sectionTitle}>Do we pick up from you?</h2>
            <p className="mt-3 text-muted">Check your PIN code. We come to your door, so you don’t have to go anywhere.</p>
            <div className="mt-8 lg:mt-[4svh]">
              <PickupChecker />
            </div>
          </div>
          <div>
            <h2 className="text-2xl font-bold">Phones we buy</h2>
            <ul className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-5">
              {BRANDS.map((b) => (
                <li key={b.slug}>
                  <Link
                    href={`/sell/${b.slug}`}
                    className="flex h-[clamp(4.5rem,11svh,6rem)] flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface px-2 transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <Image src={b.logo} alt="" width={96} height={48} className="h-7 w-auto max-w-[80%] object-contain" />
                    <span className="text-xs font-semibold text-muted">{b.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      {/* Questions and a last way into the price check. */}
      <section id="faq" className={`screen-fit scroll-mt-16 bg-surface ${sectionPad}`}>
        <Container className="grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-14">
          <div>
            <h2 className={sectionTitle}>Questions people ask</h2>
            <div className="mt-6 lg:mt-[3svh]">
              <FaqList />
            </div>
          </div>
          <div className="relative -rotate-2 rounded-[2rem] bg-tag p-8 pl-14 lg:p-[clamp(1.5rem,5svh,2.75rem)] lg:pl-16">
            <span aria-hidden className="absolute left-6 top-1/2 size-5 -translate-y-1/2 rounded-full bg-surface ring-4 ring-tag-deep" />
            <p className="font-display text-[clamp(2rem,4.5vw,2.75rem)] font-extrabold leading-[1.05] tracking-tight text-ink">
              Your phone has a price. Find out what it is.
            </p>
            <p className="mt-3 text-ink/75">It takes three taps, and you don’t need an account to see it.</p>
            <LinkButton href="#check-price" size="lg" variant="dark" className="mt-6">
              See my top price
            </LinkButton>
          </div>
        </Container>
      </section>
    </main>
  );
}
