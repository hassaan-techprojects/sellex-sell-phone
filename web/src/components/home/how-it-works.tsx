"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { STEPS } from "@/data/site";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";

// The phone the demo picks in step 1; step 3 shows its real price.
const DEMO = {
  brand: "Apple",
  model: "iPhone 12",
  storage: "64GB",
  storages: ["64GB", "128GB", "256GB"],
  image: "/assets/Models/iphone/iPhone 12.png",
};
const NEXT_STEP_MS = 1200; // pause after a step's action before moving on
const OFFER_HOLD_MS = 4500; // time on the offer before starting over

type Price = { status: "loading" } | { status: "ready"; amount: number } | { status: "unavailable" };

// Counts up every `ms` while `run` is true. With reduced motion it jumps to
// the end so each picture shows its finished state.
function useTicks(ms: number, run: boolean, reduced: boolean) {
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    if (!run || reduced) return;
    const timer = window.setInterval(() => setTicks((t) => t + 1), ms);
    return () => window.clearInterval(timer);
  }, [ms, run, reduced]);
  return reduced ? Number.MAX_SAFE_INTEGER : ticks;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    const frame = requestAnimationFrame(update);
    query.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      query.removeEventListener("change", update);
    };
  }, []);
  return reduced;
}

// Calls `onDone` once, the first time `finished` becomes true.
function useDoneOnce(finished: boolean, onDone: () => void) {
  const called = useRef(false);
  useEffect(() => {
    if (finished && !called.current) {
      called.current = true;
      onDone();
    }
  }, [finished, onDone]);
}

// The three selling steps as one connected demo: step 1 searches for a phone
// and picks its storage, which moves on to step 2; answering the glass
// question moves on to step 3, which shows the real "get up to" price for
// that phone. Then it starts over. Picking a step jumps to it. Moving on
// waits while the section is hovered or focused, and there's a pause button;
// with reduced motion nothing plays by itself.
export function HowItWorks() {
  const [active, setActive] = useState(0);
  const [run, setRun] = useState(0); // bumps to replay a step from the start
  const [done, setDone] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [paused, setPaused] = useState(false);
  const [price, setPrice] = useState<Price>({ status: "loading" });
  const reduced = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const fetched = useRef(false);

  const goTo = (i: number) => {
    setActive(i);
    setDone(false);
    setRun((r) => r + 1);
  };

  // Start from step 1 each time the section scrolls into view, and fetch the
  // demo phone's price the first time.
  useEffect(() => {
    const node = root.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting);
        if (!entry.isIntersecting) return;
        setActive(0);
        setDone(false);
        setRun((r) => r + 1);
        if (fetched.current) return;
        fetched.current = true;
        const query = new URLSearchParams({ brand: DEMO.brand, model: DEMO.model, storage: DEMO.storage });
        fetch(`/api/admin/public-price?${query}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((d) =>
            setPrice(d.available && d.price != null ? { status: "ready", amount: Number(d.price) } : { status: "unavailable" })
          )
          .catch(() => setPrice({ status: "unavailable" }));
      },
      { threshold: 0.4 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const animating = visible && !paused && !reduced;
  const canAdvance = animating && !hovered;

  useEffect(() => {
    if (!done || !canAdvance) return;
    const last = active === STEPS.length - 1;
    const timer = window.setTimeout(
      () => {
        setActive(last ? 0 : active + 1);
        setDone(false);
        setRun((r) => r + 1);
      },
      last ? OFFER_HOLD_MS : NEXT_STEP_MS
    );
    return () => window.clearTimeout(timer);
  }, [done, canAdvance, active]);

  const onKey = (e: KeyboardEvent) => {
    const delta = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (active + delta + STEPS.length) % STEPS.length;
    goTo(next);
    tabs.current[next]?.focus();
  };

  const screen = { run: animating, reduced, onDone: () => setDone(true) };

  return (
    <div
      ref={root}
      className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_1fr] lg:gap-10"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHovered(false)}
    >
      <div>
        <div
          role="tablist"
          aria-label="Selling steps"
          aria-orientation="vertical"
          className="flex flex-col gap-3 lg:gap-[clamp(0.5rem,1.4svh,0.75rem)]"
          onKeyDown={onKey}
        >
          {STEPS.map((step, i) => (
            <button
              key={step.title}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              id={`step-tab-${i}`}
              role="tab"
              type="button"
              aria-selected={active === i}
              aria-controls="step-panel"
              tabIndex={active === i ? 0 : -1}
              onClick={() => goTo(i)}
              className={cn(
                "flex gap-4 rounded-3xl p-5 text-left transition-colors duration-300 lg:py-[clamp(0.9rem,2.6svh,1.25rem)]",
                active === i ? "bg-wine-600 text-white" : "bg-surface text-text hover:bg-blush"
              )}
            >
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-full font-display text-lg font-extrabold transition-colors duration-300",
                  active === i ? "bg-tag text-ink" : "bg-blush text-wine-700"
                )}
              >
                {i + 1}
              </span>
              <span>
                <span className={cn("block font-display text-xl font-bold transition-colors duration-300", active === i ? "text-white" : "text-ink")}>
                  {step.title}
                </span>
                <span className={cn("mt-1 block text-sm leading-relaxed transition-colors duration-300", active === i ? "text-white/80" : "text-muted")}>
                  {step.body}
                </span>
              </span>
            </button>
          ))}
        </div>
        {!reduced && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="mt-2 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold text-wine-700 hover:bg-blush"
          >
            <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
              {paused ? <path d="M4 2.5v11l9-5.5-9-5.5Z" /> : <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />}
            </svg>
            {paused ? "Play steps" : "Pause steps"}
          </button>
        )}
      </div>

      <div
        id="step-panel"
        role="tabpanel"
        aria-labelledby={`step-tab-${active}`}
        className="relative grid min-h-72 place-items-center overflow-hidden rounded-[2rem] bg-blush p-6 lg:min-h-0"
      >
        {/* Remounts per run so each picture plays from the start. */}
        <div key={`${active}-${run}`} className="w-full max-w-sm animate-fade">
          {active === 0 && <PickPhoneScreen {...screen} />}
          {active === 1 && <ConditionScreen {...screen} />}
          {active === 2 && <OfferScreen {...screen} price={price} />}
        </div>
      </div>
    </div>
  );
}

type ScreenProps = { run: boolean; reduced: boolean; onDone: () => void };

// Small moving pictures of the real screens. Decorative: the step text says it all.
function PickPhoneScreen({ run, reduced, onDone }: ScreenProps) {
  const t = useTicks(90, run, reduced);
  const typed = DEMO.model.slice(0, Math.min(t, DEMO.model.length));
  const showModel = t > DEMO.model.length + 4;
  const pickedStorage = t > DEMO.model.length + 14;
  useDoneOnce(pickedStorage, onDone);
  return (
    <div aria-hidden className="rounded-3xl bg-surface p-5 shadow-card">
      <div className="flex items-center rounded-full border border-wine-300 bg-canvas px-4 py-2.5 text-sm text-ink">
        {typed}
        {!showModel && <span className="ml-0.5 inline-block h-4 w-px animate-pulse bg-wine-600" />}
      </div>
      <div
        className={cn(
          "mt-4 flex items-center gap-4 rounded-2xl bg-blush p-3 transition-[opacity,transform] duration-500",
          showModel ? "opacity-100" : "translate-y-2 opacity-0"
        )}
      >
        <Image src={DEMO.image} alt="" width={64} height={64} className="size-16 object-contain" />
        <div>
          <p className="font-semibold text-ink">{DEMO.model}</p>
          <div className="mt-2 flex gap-1.5">
            {DEMO.storages.map((s) => (
              <span
                key={s}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-300",
                  pickedStorage && s === DEMO.storage ? "bg-wine-600 text-white" : "bg-surface text-ink"
                )}
              >
                {s}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const GLASS = ["No scratch or crack", "Minor scratches", "Heavy scratches", "Screen cracked or glass broken"];

function ConditionScreen({ run, reduced, onDone }: ScreenProps) {
  const t = useTicks(450, run, reduced);
  // Hover over each answer in turn, then settle on the first one.
  const focus = t < 1 ? -1 : t <= GLASS.length ? t - 1 : 0;
  const answered = t > GLASS.length;
  useDoneOnce(answered, onDone);
  return (
    <div aria-hidden className="rounded-3xl bg-surface p-5 shadow-card">
      <p className="text-xs font-semibold text-muted">
        {DEMO.model}, {DEMO.storage}
      </p>
      <div className="mt-2 h-1.5 rounded-full bg-line">
        <div className={cn("h-full rounded-full bg-wine-600 transition-[width] duration-700", answered ? "w-1/2" : "w-1/4")} />
      </div>
      <p className="mt-4 font-display text-lg font-bold text-ink">Touch glass condition</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {GLASS.map((option, i) => (
          <span
            key={option}
            className={cn(
              "rounded-2xl border-2 px-4 py-3 text-sm font-semibold transition-colors duration-300",
              answered && i === 0
                ? "border-wine-600 bg-blush text-wine-700"
                : focus === i
                  ? "border-wine-300 text-ink"
                  : "border-line text-ink"
            )}
          >
            {option}
          </span>
        ))}
      </div>
    </div>
  );
}

function OfferScreen({ run, reduced, onDone, price }: ScreenProps & { price: Price }) {
  const t = useTicks(500, run, reduced);
  useDoneOnce(t >= 2, onDone);
  return (
    <div aria-hidden className="space-y-3">
      <div className="relative origin-[1.25rem_50%] animate-swing-in rounded-[1.25rem] bg-tag py-4 pl-11 pr-5 text-ink shadow-card">
        <span className="absolute left-4 top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-blush ring-2 ring-tag-deep" />
        <p className="text-sm font-semibold">Your offer, up to</p>
        {price.status === "ready" ? (
          <p className="font-display text-4xl font-extrabold tabular-nums">{formatINR(price.amount)}</p>
        ) : (
          <div className={cn("mt-2 h-8 w-40 rounded-lg bg-ink/15", price.status === "loading" && "animate-pulse")} />
        )}
        <p className="mt-1 text-xs font-medium text-ink/70">
          {DEMO.model}, {DEMO.storage}, no scratches
        </p>
      </div>
      <div
        className={cn(
          "flex items-center gap-3 rounded-3xl bg-surface p-4 shadow-card transition-[opacity,transform] duration-500",
          t >= 2 ? "opacity-100" : "translate-y-2 opacity-0"
        )}
      >
        <span className="grid size-10 place-items-center rounded-full bg-blush text-wine-600">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.5" />
          </svg>
        </span>
        <div>
          <p className="text-sm font-semibold text-ink">Pickup at your door</p>
          <p className="text-xs text-muted">Choose your Bengaluru area by PIN code</p>
        </div>
      </div>
    </div>
  );
}
