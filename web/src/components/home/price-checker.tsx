"use client";

/* eslint-disable @next/next/no-img-element -- model photos come from saved links on any https host */
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BRANDS, type Brand } from "@/data/site";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import { modelImage, slugify } from "@/lib/slug";

type Model = { id: number; name: string; image_url: string | null; series: string | null; storages: string[] };
type Models = { status: "loading" } | { status: "ready"; list: Model[] } | { status: "error" };
type Price = { status: "loading" } | { status: "ready"; amount: number } | { status: "unset" } | { status: "error" };

// Counts up to the price once, so the tag "rings up". Jumps straight to the
// number for people who prefer reduced motion.
function useCountUp(target: number | null) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target == null) return;
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = duration ? Math.min(1, (now - start) / duration) : 1;
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9+]/g, "");

// The hero's live price check: brand, then model, then storage, then the
// highest price from the catalogue on a price tag. Uses the same public APIs
// as the sell pages and hands over to the storage page to continue.
export function PriceChecker() {
  const [brand, setBrand] = useState<Brand | null>(null);
  const [models, setModels] = useState<Models>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [model, setModel] = useState<Model | null>(null);
  const [storage, setStorage] = useState<string | null>(null);
  const [price, setPrice] = useState<Price>({ status: "loading" });
  const pending = useRef<AbortController | null>(null);

  const load = (url: string) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    return fetch(url, { signal: controller.signal }).then((r) =>
      r.ok ? r.json() : Promise.reject(new Error("Request failed"))
    );
  };

  const chooseBrand = (next: Brand) => {
    setBrand(next);
    setModel(null);
    setStorage(null);
    setQuery("");
    setModels({ status: "loading" });
    load(`/api/admin/public-catalogue?${new URLSearchParams({ brand: next.name })}`)
      .then((d) => setModels({ status: "ready", list: (d.models as Model[]).filter((m) => m.storages.length > 0) }))
      .catch((e) => e.name !== "AbortError" && setModels({ status: "error" }));
  };

  const chooseStorage = (next: string) => {
    if (!brand || !model) return;
    setStorage(next);
    setPrice({ status: "loading" });
    load(`/api/admin/public-price?${new URLSearchParams({ brand: brand.name, model: model.name, storage: next })}`)
      .then((d) =>
        setPrice(d.available && d.price != null ? { status: "ready", amount: Number(d.price) } : { status: "unset" })
      )
      .catch((e) => e.name !== "AbortError" && setPrice({ status: "error" }));
  };

  const reset = () => {
    pending.current?.abort();
    setBrand(null);
    setModel(null);
    setStorage(null);
  };

  const matches = useMemo(() => {
    if (models.status !== "ready") return [];
    const q = plain(query);
    return q ? models.list.filter((m) => plain(m.name).includes(q)) : models.list;
  }, [models, query]);

  const shownPrice = useCountUp(price.status === "ready" ? price.amount : null);
  const step = !brand ? 1 : !model ? 2 : !storage ? 3 : 4;

  return (
    <div className="flex h-full flex-col rounded-[1.75rem] bg-surface p-5 text-text border border-line shadow-card sm:p-6">
      {/* What's been picked so far; each part can be changed. */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <h2 className="mr-auto text-xl font-bold">See the most you can get</h2>
        {brand && (
          <button type="button" onClick={reset} className="rounded-full bg-blush px-3 py-1.5 font-semibold text-wine-700 hover:bg-wine-100">
            {brand.name}
            <span className="sr-only">, change brand</span>
          </button>
        )}
        {model && (
          <button
            type="button"
            onClick={() => {
              setModel(null);
              setStorage(null);
            }}
            className="rounded-full bg-blush px-3 py-1.5 font-semibold text-wine-700 hover:bg-wine-100"
          >
            {model.name}
            <span className="sr-only">, change model</span>
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-muted">Pick your phone to see our top price. Your final offer comes after a few questions about its condition.</p>
      <ol className="mt-3 grid grid-cols-3 gap-1.5" aria-label={`Step ${Math.min(step, 3)} of 3`}>
        {["Brand", "Model", "Storage"].map((label, i) => (
          <li key={label} className="text-xs font-semibold text-muted">
            <span className={cn("mb-1.5 block h-1 rounded-full", step > i ? "bg-wine-600" : "bg-line")} />
            {label}
          </li>
        ))}
      </ol>

      <div className="mt-4 flex min-h-0 flex-1 flex-col" aria-live="polite">
        {step === 1 && (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 sm:gap-3">
            {BRANDS.map((b) => (
              <button
                key={b.slug}
                type="button"
                onClick={() => chooseBrand(b)}
                className="flex h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-line px-2 sm:h-28 lg:h-[clamp(5.5rem,14svh,7.5rem)] transition-[border-color,background-color] hover:border-wine-300 hover:bg-blush"
              >
                <Image src={b.logo} alt="" width={120} height={60} className="h-9 w-auto max-w-[80%] object-contain sm:h-10 lg:h-[clamp(2rem,5.5svh,3rem)]" />
                <span className="text-sm font-semibold text-ink">{b.name}</span>
              </button>
            ))}
          </div>
        )}

        {step === 2 && (
          <>
            <label htmlFor="model-search" className="sr-only">
              Search {brand?.name} models
            </label>
            <input
              id="model-search"
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${brand?.name} models`}
              className="w-full rounded-full border border-line bg-canvas px-5 py-3 text-base outline-none focus:border-wine-500 focus:bg-surface"
            />
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 max-lg:max-h-80">
              {models.status === "loading" && (
                <ul className="space-y-2" aria-label="Loading models">
                  {Array.from({ length: 5 }, (_, i) => (
                    <li key={i} className="h-14 animate-pulse rounded-2xl bg-canvas" />
                  ))}
                </ul>
              )}
              {models.status === "error" && (
                <p className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">
                  Models didn’t load.{" "}
                  <button type="button" className="font-semibold underline" onClick={() => brand && chooseBrand(brand)}>
                    Try again
                  </button>
                </p>
              )}
              {models.status === "ready" && matches.length === 0 && (
                <p className="p-4 text-sm text-muted">
                  No {brand?.name} model matches “{query}”. Check the spelling, or{" "}
                  <Link href={`/sell/${brand?.slug}`} className="font-semibold text-wine-600 underline">
                    see all {brand?.name} models
                  </Link>
                  .
                </p>
              )}
              {models.status === "ready" && matches.length > 0 && (
                <ul className="space-y-1.5">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setModel(m)}
                        className="flex w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left hover:bg-blush"
                      >
                        <img
                          src={modelImage(m.image_url, brand!.name, m.name)}
                          alt=""
                          loading="lazy"
                          className="size-11 shrink-0 rounded-xl bg-canvas object-contain p-1"
                        />
                        <span className="font-semibold text-ink">{m.name}</span>
                        <span className="ml-auto text-xs text-muted">
                          {m.storages.length} {m.storages.length === 1 ? "variant" : "variants"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {step === 3 && model && brand && (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
            <img
              src={modelImage(model.image_url, brand.name, model.name)}
              alt={model.name}
              className="h-[clamp(7rem,22svh,11rem)] w-auto object-contain"
            />
            <div>
              <p className="font-semibold text-ink">Which storage does it have?</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {model.storages.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => chooseStorage(s)}
                    className="min-w-20 rounded-full border-2 border-line px-4 py-2 font-semibold text-ink hover:border-wine-600 hover:bg-blush"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 4 && model && brand && storage && (
          <div className="flex flex-1 flex-col justify-center gap-5">
            <div className="flex items-center gap-4">
              <img
                src={modelImage(model.image_url, brand.name, model.name)}
                alt=""
                className="h-[clamp(5rem,16svh,8rem)] w-16 shrink-0 object-contain sm:w-20"
              />
              <div className="min-w-0 flex-1">
                {price.status === "loading" && <div className="h-28 animate-pulse rounded-[1.25rem] bg-tag/40" />}
                {price.status === "ready" && (
                  <div className="relative mr-2 origin-[1.25rem_50%] animate-swing-in rounded-[1.25rem] bg-tag py-4 pl-10 pr-4 text-ink shadow-[0_18px_40px_-14px_rgb(42_8_21/0.5)]">
                    <span aria-hidden className="absolute left-4 top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-surface ring-2 ring-tag-deep" />
                    <p className="text-sm font-semibold">Get up to</p>
                    <p className="font-display text-[clamp(1.9rem,5.5svh,2.6rem)] font-extrabold leading-none tracking-tight tabular-nums">
                      {formatINR(shownPrice)}
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-ink/70">
                      {model.name}, {storage}
                    </p>
                  </div>
                )}
                {price.status === "unset" && (
                  <p className="rounded-[1.25rem] bg-canvas p-4 text-sm text-text">
                    We haven’t set a price for the {storage} {model.name} yet, so it can’t be sold online right now.
                  </p>
                )}
                {price.status === "error" && (
                  <p className="rounded-[1.25rem] bg-danger-soft p-4 text-sm text-danger">
                    The price didn’t load.{" "}
                    <button type="button" className="font-semibold underline" onClick={() => chooseStorage(storage)}>
                      Try again
                    </button>
                  </p>
                )}
              </div>
            </div>
            {price.status === "ready" && (
              <p className="text-sm text-muted">
                That’s the most we pay for this phone in perfect condition. A few questions about its condition set your
                final offer.
              </p>
            )}
            <div className="flex flex-col gap-2">
              {price.status === "ready" && (
                <Link
                  href={`/sell/${brand.slug}/${slugify(model.name)}/${slugify(storage)}`}
                  className={buttonClass("primary", "lg")}
                >
                  Get my final offer
                </Link>
              )}
              <button type="button" onClick={() => setStorage(null)} className={buttonClass("ghost", "md")}>
                Change storage
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
