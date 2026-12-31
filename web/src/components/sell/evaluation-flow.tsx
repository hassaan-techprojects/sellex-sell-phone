"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuthPanel } from "@/components/sell/auth-panel";
import { Button, LinkButton } from "@/components/ui/button";
import { OptionCard } from "@/components/ui/option-card";
import { inputClass } from "@/components/ui/field";
import { Alert, Badge, Card, Skeleton } from "@/components/ui/primitives";
import {
  ACCESSORIES,
  buildReport,
  buildSummary,
  EMPTY_ANSWERS,
  FUNCTIONAL_OPTIONS,
  hasFault,
  OVERALL_QUESTIONS,
  PHYSICAL_GROUPS,
  WARRANTY_RANGES,
  type Answers,
} from "@/data/evaluation";
import { fitUpload } from "@/lib/compress-image";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";

type Device = { brand: string; model: string; storage: string; pin: string; area: string };
type Stage = "overall" | "physical" | "functional" | "warranty" | "auth" | "offer" | "photos" | "done";

const STAGES: { key: Stage; label: string }[] = [
  { key: "overall", label: "Overall" },
  { key: "physical", label: "Physical" },
  { key: "functional", label: "Functional" },
  { key: "warranty", label: "Warranty" },
];

type Saved = { stage: Stage; overallIndex: number; answers: Answers };

export function EvaluationFlow({ device }: { device: Device }) {
  const storageKey = `sellex-eval:${device.brand}|${device.model}|${device.storage}`;
  const [stage, setStage] = useState<Stage>("overall");
  const [overallIndex, setOverallIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>(EMPTY_ANSWERS);
  const [restored, setRestored] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Restore progress from this browser tab so a refresh doesn't lose answers.
  // sessionStorage only exists in the browser, so this must run after mount.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null") as Saved | null;
      if (saved?.answers) {
        setAnswers({ ...EMPTY_ANSWERS, ...saved.answers });
        setOverallIndex(Math.min(3, Math.max(0, saved.overallIndex || 0)));
        // Resume at a question stage; offer and upload steps are re-checked fresh.
        const resumable: Stage[] = ["overall", "physical", "functional", "warranty"];
        setStage(resumable.includes(saved.stage) ? saved.stage : "warranty");
      }
    } catch {
      sessionStorage.removeItem(storageKey);
    }
    setRestored(true);
  }, [storageKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!restored || stage === "done") return;
    sessionStorage.setItem(storageKey, JSON.stringify({ stage, overallIndex, answers } satisfies Saved));
  }, [restored, stage, overallIndex, answers, storageKey]);

  // Move focus to the new question so screen readers announce it.
  const go = useCallback((next: Stage) => {
    setStage(next);
    requestAnimationFrame(() => {
      headingRef.current?.focus();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }, []);

  const fault = hasFault(answers);
  const stageIndex = STAGES.findIndex((s) => s.key === stage);
  const progress =
    stage === "overall" ? overallIndex * 6.25 : stage === "physical" ? 25 : stage === "functional" ? 50 : stage === "warranty" ? 75 : 100;

  const update = (patch: Partial<Answers>) => setAnswers((a) => ({ ...a, ...patch }));

  async function finishQuestions() {
    const r = await fetch("/api/auth/me").catch(() => null);
    go(r?.ok ? "offer" : "auth");
  }

  if (!restored) {
    return <Skeleton className="h-96" />;
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px] lg:items-start">
      <div>
        {stageIndex >= 0 && (
          <div className="mb-8">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-wine-700">
                Step {stageIndex + 1} of 4 · {STAGES[stageIndex].label} condition
              </span>
              <span className="text-muted">{Math.round(progress)}%</span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-line"
              role="progressbar"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Evaluation progress"
            >
              <div className="h-full rounded-full bg-wine-600 transition-[width] duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {stage === "overall" && (
          <Question
            headingRef={headingRef}
            eyebrow={`Question ${overallIndex + 1} of 4`}
            title={OVERALL_QUESTIONS[overallIndex][0]}
            help={OVERALL_QUESTIONS[overallIndex][1]}
          >
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              {(["Yes", "No"] as const).map((a) => (
                <OptionCard
                  key={a}
                  selected={answers.overall.find((x) => x.index === overallIndex)?.answer === a}
                  onClick={() => {
                    update({
                      overall: [...answers.overall.filter((x) => x.index !== overallIndex), { index: overallIndex, answer: a }].sort(
                        (x, y) => x.index - y.index
                      ),
                    });
                  }}
                  className="min-h-16 justify-center text-base"
                >
                  {a}
                </OptionCard>
              ))}
            </div>
            <NavRow
              onBack={overallIndex > 0 ? () => setOverallIndex((i) => i - 1) : undefined}
              nextLabel={overallIndex === 3 ? "Continue to physical condition" : "Next question"}
              disabled={!answers.overall.some((x) => x.index === overallIndex)}
              onNext={() => (overallIndex < 3 ? setOverallIndex((i) => i + 1) : go("physical"))}
            />
          </Question>
        )}

        {stage === "physical" && (
          <Question
            headingRef={headingRef}
            eyebrow="4 required sections"
            title="Select the condition of each part of your phone"
            help="Choose one option in every section."
          >
            <div className="space-y-8">
              {PHYSICAL_GROUPS.map((g) => (
                <fieldset key={g.key}>
                  <legend className="flex items-center gap-2 text-base font-bold text-ink">
                    {g.title}
                    {answers.physical[g.key] && <Badge tone="success">Answered</Badge>}
                  </legend>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {g.options.map(([label]) => (
                      <OptionCard
                        key={label}
                        selected={answers.physical[g.key] === label}
                        onClick={() => update({ physical: { ...answers.physical, [g.key]: label } })}
                      >
                        {label}
                      </OptionCard>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <NavRow
              onBack={() => {
                setOverallIndex(3);
                go("overall");
              }}
              nextLabel={
                PHYSICAL_GROUPS.every((g) => answers.physical[g.key])
                  ? "Continue to functional issues"
                  : "Answer every section to continue"
              }
              disabled={!PHYSICAL_GROUPS.every((g) => answers.physical[g.key])}
              onNext={() => go("functional")}
            />
          </Question>
        )}

        {stage === "functional" && (
          <Question
            headingRef={headingRef}
            eyebrow="Optional · select all that apply"
            title="Does your phone have any of these issues?"
            help="Select every fault that applies, or continue without selecting anything if your phone has no faults."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {FUNCTIONAL_OPTIONS.map(([key, label]) => (
                <OptionCard
                  key={key}
                  selected={answers.functional.includes(key)}
                  onClick={() =>
                    update({
                      functional: answers.functional.includes(key)
                        ? answers.functional.filter((k) => k !== key)
                        : [...answers.functional, key],
                    })
                  }
                >
                  {label}
                </OptionCard>
              ))}
            </div>
            <NavRow
              onBack={() => go("physical")}
              nextLabel={answers.functional.length ? "Continue to warranty" : "No issues — continue"}
              onNext={() => go("warranty")}
            />
          </Question>
        )}

        {stage === "warranty" && (
          <Question
            headingRef={headingRef}
            eyebrow="Warranty and accessories"
            title={fault ? "Warranty condition" : "How old is your phone?"}
            help={
              fault
                ? "A physical or functional fault was reported, so we don’t need the phone’s age."
                : "Select the purchase-age range, or enter the exact age in months. A valid bill is required for the first three options."
            }
          >
            {!fault && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {WARRANTY_RANGES.map((label, i) => (
                    <OptionCard
                      key={label}
                      selected={answers.warranty === `range-${i}`}
                      onClick={() => update({ warranty: `range-${i}`, customAge: "" })}
                    >
                      {label}
                    </OptionCard>
                  ))}
                </div>
                <div className="mt-5 max-w-xs">
                  <label htmlFor="custom-age" className="mb-1.5 block text-sm font-semibold text-ink">
                    Or enter the age in months
                  </label>
                  <input
                    id="custom-age"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={240}
                    step={1}
                    placeholder="Example: 14"
                    value={answers.customAge}
                    onChange={(e) => {
                      const v = e.target.value;
                      const valid = /^\d+$/.test(v.trim()) && Number(v) >= 0 && Number(v) <= 240;
                      update({ customAge: v, warranty: valid ? "custom" : null });
                    }}
                    className={inputClass}
                  />
                </div>
              </>
            )}

            <h3 className="mt-10 text-base font-bold">Which accessories do you have?</h3>
            <p className="mt-1 text-sm text-muted">Select all that you’ll hand over with the phone.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {ACCESSORIES.map(([key, label]) => (
                <OptionCard
                  key={key}
                  selected={answers.accessories.includes(key)}
                  onClick={() =>
                    update({
                      accessories: answers.accessories.includes(key)
                        ? answers.accessories.filter((k) => k !== key)
                        : [...answers.accessories, key],
                    })
                  }
                >
                  {label}
                </OptionCard>
              ))}
            </div>
            <NavRow
              onBack={() => go("functional")}
              nextLabel="See my offer"
              disabled={!fault && answers.warranty === null}
              onNext={finishQuestions}
            />
          </Question>
        )}

        {stage === "auth" && (
          <Card className="p-6 sm:p-10">
            <h2 ref={headingRef} tabIndex={-1} className="sr-only">
              Sign in to see your offer
            </h2>
            <AuthPanel onSignedIn={() => go("offer")} />
            <div className="mt-6 text-center">
              <button type="button" onClick={() => go("warranty")} className="text-sm font-medium text-muted hover:text-ink">
                ← Back to the questions
              </button>
            </div>
          </Card>
        )}

        {stage === "offer" && (
          <Offer
            headingRef={headingRef}
            device={device}
            answers={answers}
            onEdit={() => go("overall")}
            onAccept={() => go("photos")}
            onNeedsAuth={() => go("auth")}
          />
        )}

        {(stage === "photos" || stage === "done") && (
          <Submit
            headingRef={headingRef}
            device={device}
            answers={answers}
            onDone={() => {
              sessionStorage.removeItem(storageKey);
              setStage("done");
            }}
            onBack={() => go("offer")}
            done={stage === "done"}
          />
        )}
      </div>

      <Summary device={device} answers={answers} stage={stage} />
    </div>
  );
}

function Question({
  headingRef,
  eyebrow,
  title,
  help,
  children,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  eyebrow: string;
  title: string;
  help: string;
  children: React.ReactNode;
}) {
  return (
    <section key={title} className="animate-rise">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-wine-600">{eyebrow}</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-2xl font-extrabold outline-none sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 max-w-2xl text-muted">{help}</p>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function NavRow({
  onBack,
  onNext,
  nextLabel,
  disabled,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-10 flex items-center gap-3 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
      {onBack && (
        <Button variant="secondary" size="lg" onClick={onBack}>
          Back
        </Button>
      )}
      <Button size="lg" className="flex-1 sm:flex-none" disabled={disabled} onClick={onNext}>
        {nextLabel}
      </Button>
    </div>
  );
}

type OfferState =
  | { status: "loading" }
  | { status: "ready"; price: number; upto: number | null }
  | { status: "error"; message: string };

function Offer({
  headingRef,
  device,
  answers,
  onEdit,
  onAccept,
  onNeedsAuth,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  device: Device;
  answers: Answers;
  onEdit: () => void;
  onAccept: () => void;
  onNeedsAuth: () => void;
}) {
  const [state, setState] = useState<OfferState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const needsAuth = useRef(onNeedsAuth);
  useEffect(() => {
    needsAuth.current = onNeedsAuth;
  });
  const { brand, model, storage } = device;

  useEffect(() => {
    const controller = new AbortController();
    const q = new URLSearchParams({ brand, model, storage });
    Promise.all([
      fetch("/api/admin/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand, model, storage, report: buildReport(answers) }),
        signal: controller.signal,
      }),
      fetch(`/api/admin/public-price?${q}`, { signal: controller.signal }).catch(() => null),
    ])
      .then(async ([quoteRes, uptoRes]) => {
        if (quoteRes.status === 401) return needsAuth.current();
        const quote = await quoteRes.json().catch(() => ({}));
        if (!quoteRes.ok || !quote.success) throw new Error(quote.message || "We couldn’t calculate your offer.");
        const upto = uptoRes?.ok ? await uptoRes.json().catch(() => null) : null;
        setState({ status: "ready", price: Number(quote.price), upto: upto?.available ? Number(upto.price) : null });
      })
      .catch((e) => e.name !== "AbortError" && setState({ status: "error", message: e.message }));
    return () => controller.abort();
  }, [brand, model, storage, answers, attempt]);

  return (
    <section className="animate-rise">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-wine-600">Your offer</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-2xl font-extrabold outline-none sm:text-3xl">
        Here’s what we can offer for your {device.model}
      </h1>

      {state.status === "loading" && <Skeleton className="mt-6 h-48" />}

      {state.status === "error" && (
        <Alert tone="danger" className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <span>{state.message}</span>
          <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </Button>
        </Alert>
      )}

      {state.status === "ready" && (
        <>
          <div className="mt-6 overflow-hidden rounded-card bg-night text-white">
            <div className="p-6 sm:p-8">
              {state.upto != null && <p className="text-sm text-white/60">Get up to {formatINR(state.upto)}</p>}
              <p className="mt-1 text-sm font-semibold text-white/80">Your best price</p>
              <p className="mt-1 animate-rise font-display text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
                {formatINR(state.price)}
              </p>
              <p className="mt-4 text-sm text-white/70">The final amount is confirmed after our team inspects the phone at pickup.</p>
            </div>
            <div className="flex items-center gap-2 border-t border-white/10 bg-white/5 px-6 py-4 text-sm text-white/80 sm:px-8">
              <svg viewBox="0 0 20 20" className="size-5 shrink-0 text-wine-300" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M10 18s6-5.3 6-10a6 6 0 1 0-12 0c0 4.7 6 10 6 10Z" />
                <circle cx="10" cy="8" r="2" />
              </svg>
              Pickup from {device.area}, Bengaluru – {device.pin}
            </div>
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" onClick={onAccept}>
              Sell my phone
            </Button>
            <Button size="lg" variant="secondary" onClick={onEdit}>
              Change my answers
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted">There’s no obligation. You can stop here if you don’t want to sell.</p>
        </>
      )}
    </section>
  );
}

type Side = "front" | "back";

function Submit({
  headingRef,
  device,
  answers,
  onDone,
  onBack,
  done,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  device: Device;
  answers: Answers;
  onDone: () => void;
  onBack: () => void;
  done: boolean;
}) {
  const [photos, setPhotos] = useState<Record<Side, File | null>>({ front: null, back: null });
  const [photoErrors, setPhotoErrors] = useState<Record<Side, string | null>>({ front: null, back: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);

  async function choose(side: Side, file: File | undefined) {
    if (!file) return;
    setPhotoErrors((p) => ({ ...p, [side]: null }));
    try {
      const fitted = await fitUpload(file);
      setPhotos((p) => ({ ...p, [side]: fitted }));
    } catch (e) {
      setPhotos((p) => ({ ...p, [side]: null }));
      setPhotoErrors((p) => ({ ...p, [side]: (e as Error).message }));
    }
  }

  async function submit() {
    if (busy) return;
    if (!photos.front || !photos.back) {
      setError("Please add both the front and back photos before submitting.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Re-check the price on the server right before submitting.
      const quoteRes = await fetch("/api/admin/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: device.brand, model: device.model, storage: device.storage, report: buildReport(answers) }),
      });
      const quote = await quoteRes.json().catch(() => ({}));
      if (!quoteRes.ok || !quote.success) throw new Error(quote.message || "We couldn’t confirm your price. Please try again.");

      const form = new FormData();
      form.append("frontPhoto", photos.front);
      form.append("backPhoto", photos.back);
      form.append("quotedPrice", String(quote.price));
      form.append(
        "deviceDetails",
        JSON.stringify({ brand: device.brand, model: device.model, storage: device.storage, area: device.area, pincode: device.pin, city: "Bengaluru" })
      );
      form.append("evaluationSummary", JSON.stringify(buildSummary(answers)));
      const res = await fetch("/api/admin/requests", { method: "POST", body: form });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) throw new Error(result.message || "Your request could not be submitted.");
      setRequestId(result.request.request_id);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="animate-rise text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-success-soft text-success">
          <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <h1 ref={headingRef} tabIndex={-1} className="mt-5 text-3xl font-extrabold outline-none">
          Sell request submitted
        </h1>
        {requestId && (
          <p className="mt-3 text-muted">
            Your request ID is <strong className="font-bold text-ink">{requestId}</strong>.
          </p>
        )}
        <p className="mx-auto mt-2 max-w-md text-muted">
          Our team will review your request and contact you to arrange the pickup from {device.area}.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <LinkButton href="/" variant="secondary" size="lg">
            Back to home
          </LinkButton>
          <LinkButton href="/sell" size="lg">
            Sell another phone
          </LinkButton>
        </div>
      </section>
    );
  }

  return (
    <section className="animate-rise">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-wine-600">Last step</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-2xl font-extrabold outline-none sm:text-3xl">
        Add photos of your phone
      </h1>
      <p className="mt-2 max-w-2xl text-muted">
        One clear photo of the front and one of the back help our team prepare for pickup. Large photos are resized
        automatically.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {(["front", "back"] as Side[]).map((side) => (
          <PhotoField
            key={side}
            side={side}
            file={photos[side]}
            error={photoErrors[side]}
            onChoose={(f) => choose(side, f)}
          />
        ))}
      </div>

      {error && (
        <Alert tone="danger" className="mt-5">
          {error}
        </Alert>
      )}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button size="lg" onClick={submit} disabled={busy}>
          {busy ? "Submitting…" : "Submit sell request"}
        </Button>
        <Button size="lg" variant="secondary" onClick={onBack} disabled={busy}>
          Back to offer
        </Button>
      </div>
    </section>
  );
}

function PhotoField({
  side,
  file,
  error,
  onChoose,
}: {
  side: Side;
  file: File | null;
  error: string | null;
  onChoose: (f: File | undefined) => void;
}) {
  const preview = useMemo(() => (file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const label = side === "front" ? "Front of the phone" : "Back of the phone";
  return (
    <div className={cn("rounded-card border p-4", error ? "border-danger" : file ? "border-success" : "border-line")}>
      <p className="text-sm font-bold text-ink">{label}</p>
      <div className="mt-3 grid aspect-[4/3] place-items-center overflow-hidden rounded-control bg-canvas">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
          <img src={preview} alt={`${label} preview`} className="h-full w-full object-contain" />
        ) : file ? (
          <span className="text-sm text-muted">{file.name}</span>
        ) : (
          <svg viewBox="0 0 48 80" className="h-2/3 text-wine-200" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <rect x="4" y="2" width="40" height="76" rx="8" />
            {side === "back" && <circle cx="16" cy="14" r="5" />}
          </svg>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-wine-600 px-3 text-sm font-semibold text-white focus-within:ring-4 focus-within:ring-wine-200 hover:bg-wine-700">
          Take photo
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onChoose(e.target.files?.[0])} />
        </label>
        <label className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-line px-3 text-sm font-semibold text-ink focus-within:ring-4 focus-within:ring-wine-200 hover:bg-wine-50">
          Choose file
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => onChoose(e.target.files?.[0])} />
        </label>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function Summary({ device, answers, stage }: { device: Device; answers: Answers; stage: Stage }) {
  const fault = hasFault(answers);
  const reached = (s: Stage) => {
    const order: Stage[] = ["overall", "physical", "functional", "warranty", "auth", "offer", "photos", "done"];
    return order.indexOf(stage) >= order.indexOf(s);
  };
  const issues = FUNCTIONAL_OPTIONS.filter(([k]) => answers.functional.includes(k)).map(([, l]) => l);

  return (
    <aside className="lg:sticky lg:top-24" aria-label="Your phone and answers">
      <Card className="p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Selling</p>
        <p className="mt-1 font-display text-lg font-extrabold text-ink">
          {device.brand} {device.model}
        </p>
        <p className="text-sm text-muted">
          {device.storage} · {device.area}, {device.pin}
        </p>
        <Link href="/sell" className="mt-2 inline-block text-sm font-semibold text-wine-600 hover:underline">
          Change phone
        </Link>

        <details className="group mt-4 border-t border-line pt-4 lg:open:block" open>
          <summary className="cursor-pointer list-none text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
            Your answers
          </summary>
          <dl className="mt-3 space-y-3 text-sm">
            <SummaryRow
              title="Overall"
              value={
                answers.overall.length
                  ? `${answers.overall.filter((a) => a.answer === "Yes").length} of ${answers.overall.length} answered Yes`
                  : "Pending"
              }
            />
            <SummaryRow
              title="Physical"
              value={
                PHYSICAL_GROUPS.every((g) => answers.physical[g.key])
                  ? PHYSICAL_GROUPS.map((g) => answers.physical[g.key]).join(", ")
                  : "Pending"
              }
            />
            <SummaryRow
              title="Functional"
              value={!reached("warranty") && !issues.length ? "Pending" : issues.length ? issues.join(", ") : "No issues"}
            />
            <SummaryRow
              title="Warranty"
              value={
                fault && reached("warranty")
                  ? "Skipped — a fault was reported"
                  : answers.warranty === "custom"
                    ? `${answers.customAge} month(s)`
                    : answers.warranty
                      ? WARRANTY_RANGES[Number(answers.warranty.slice(-1))]
                      : "Pending"
              }
            />
          </dl>
        </details>
      </Card>
    </aside>
  );
}

function SummaryRow({ title, value }: { title: string; value: string }) {
  return (
    <div>
      <dt className="font-semibold text-ink">{title}</dt>
      <dd className="text-muted">{value}</dd>
    </div>
  );
}
