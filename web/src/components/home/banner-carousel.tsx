"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

type Banner = {
  title: string;
  body: string;
  cta: string;
  href: string;
  image: string;
  imageClass: string;
  tone: string;
  ctaTone: string;
};

// Real SellEx facts only: price check, pickup coverage and faulty phones
// (all from the site's own FAQ). No invented offers or numbers.
const BANNERS: Banner[] = [
  {
    title: "What’s your old phone worth today?",
    body: "Pick your phone and see the most we pay for it, before you share anything else.",
    cta: "See my top price",
    href: "#check-price",
    image: "/images/sellex-three-phones.png",
    imageClass: "object-contain object-center mix-blend-multiply",
    tone: "bg-blush text-ink",
    ctaTone: "bg-wine-600 text-white hover:bg-wine-700",
  },
  {
    title: "We pick it up from your door",
    body: "Doorstep pickup across Bengaluru Urban. Check your PIN code in a few seconds.",
    cta: "Check pickup",
    href: "#pickup",
    image: "/images/sellex-benefit-pickup.jpg",
    imageClass: "object-cover object-top",
    tone: "bg-tag text-ink",
    ctaTone: "bg-night text-white hover:bg-black",
  },
  {
    title: "Cracked screen? Weak battery? Still sell it.",
    body: "Tell us its condition honestly and the offer takes it into account.",
    cta: "Start selling",
    href: "/sell",
    image: "/images/sellex-benefit-price.jpg",
    imageClass: "object-cover object-top",
    tone: "bg-wine-950 text-white",
    ctaTone: "bg-surface text-ink hover:bg-blush",
  },
];

const INTERVAL = 5000;

// Three banners that slide left on their own every 5 seconds. Pauses while
// hovered or focused, has a pause button (WCAG 2.2.2), and doesn't auto-play
// for people who prefer reduced motion.
export function BannerCarousel() {
  // index runs 0..BANNERS.length; the last position is a copy of banner 1, so
  // banner 3 slides left into banner 1 and then snaps back without animation.
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const current = index % BANNERS.length;
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    const frame = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(frame);
      query.removeEventListener("change", update);
    };
  }, []);

  const playing = !paused && !hovered && !reduced;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setAnimate(true);
      setIndex((i) => i + 1);
    }, INTERVAL);
    return () => window.clearTimeout(timer);
  }, [playing, index]);

  const onSlid = () => {
    if (index < BANNERS.length) return;
    setAnimate(false);
    setIndex(0);
  };
  const goTo = (i: number) => {
    setAnimate(true);
    setIndex(i);
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="SellEx highlights"
      className="relative h-full min-h-[22rem] overflow-hidden rounded-[2rem]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHovered(false)}
    >
      <div
        className={cn(
          "flex h-full",
          animate && "transition-transform duration-700 ease-[var(--ease-out-soft)] motion-reduce:transition-none"
        )}
        style={{ transform: `translateX(-${index * 100}%)` }}
        onTransitionEnd={(e) => e.target === e.currentTarget && onSlid()}
      >
        {[...BANNERS, BANNERS[0]].map((b, i) => {
          const copy = i === BANNERS.length;
          const Heading = i === 0 ? "h1" : copy ? "p" : "h2";
          return (
            <div
              key={copy ? "copy" : b.title}
              role={copy ? undefined : "group"}
              aria-roledescription={copy ? undefined : "slide"}
              aria-label={copy ? undefined : `${i + 1} of ${BANNERS.length}`}
              aria-hidden={copy || i !== current}
              inert={copy || i !== current}
              className={cn("relative grid h-full w-full shrink-0 grid-cols-[1fr_38%] overflow-hidden", b.tone)}
            >
              <div className="flex flex-col justify-center p-7 sm:p-10 lg:p-[clamp(1.5rem,5svh,3rem)]">
                <Heading
                  className={cn(
                    "font-display text-[clamp(2rem,6vw,3.25rem)] font-extrabold leading-[0.98] tracking-[-0.035em] lg:text-[clamp(2.25rem,7.5svh,4rem)]",
                    b.tone.includes("text-white") ? "text-white" : "text-ink"
                  )}
                >
                  {b.title}
                </Heading>
                <p className="mt-4 max-w-sm text-base leading-relaxed opacity-80 lg:mt-[2.5svh] lg:text-[clamp(0.95rem,2.4svh,1.15rem)]">
                  {b.body}
                </p>
                <Link
                  href={b.href}
                  className={cn("mt-6 inline-flex w-fit items-center rounded-full px-6 py-3 font-semibold transition-colors lg:mt-[4svh]", b.ctaTone)}
                >
                  {b.cta}
                </Link>
              </div>
              <div className="relative">
                <Image src={b.image} alt="" fill priority={i === 0 && !copy} sizes="(min-width: 1024px) 22vw, 40vw" className={b.imageClass} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Controls: dots, and pause/play. */}
      <div className="absolute bottom-4 left-7 flex items-center gap-2 sm:left-10 lg:left-[clamp(1.5rem,5svh,3rem)]">
        {BANNERS.map((b, i) => (
          <button
            key={b.title}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Show banner ${i + 1}`}
            aria-current={i === current}
            className={cn(
              "h-2.5 rounded-full transition-[width,background-color] duration-300",
              i === current ? "w-8 bg-current" : "w-2.5 bg-current opacity-40 hover:opacity-70",
              BANNERS[current].tone.includes("text-white") ? "text-white" : "text-ink"
            )}
          />
        ))}
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "Play banners" : "Pause banners"}
          className={cn(
            "ml-2 grid size-8 place-items-center rounded-full bg-black/20 hover:bg-black/30",
            BANNERS[current].tone.includes("text-white") ? "text-white" : "text-ink"
          )}
        >
          {paused ? (
            <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
              <path d="M4 2.5v11l9-5.5-9-5.5Z" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
              <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
