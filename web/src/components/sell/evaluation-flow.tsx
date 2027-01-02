"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthPanel } from "@/components/sell/auth-panel";
import { Button } from "@/components/ui/button";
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
import { formatINR } from "@/lib/format";

type Device = { brand: string; model: string; storage: string; pin: string; area: string };
type Stage = "overall" | "physical" | "battery" | "functional" | "warranty" | "auth" | "offer";

const STAGES: { key: Stage; label: string }[] = [
  { key: "overall", label: "Overall" },
  { key: "physical", label: "Physical" },
  { key: "battery", label: "Battery" },
  { key: "functional", label: "Functional" },
  { key: "warranty", label: "Warranty" },
];

type Saved = { stage: Stage; answers: Answers };

export function EvaluationFlow({ device }: { device: Device }) {
  const storageKey = `sellex-eval:${device.brand}|${device.model}|${device.storage}`;
  const [stage, setStage] = useState<Stage>("overall");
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
        // Resume at a question stage; the offer is re-submitted fresh after sign-in.
        const resumable: Stage[] = ["overall", "physical", "battery", "functional", "warranty"];
        setStage(resumable.includes(saved.stage) ? saved.stage : "warranty");
      }
    } catch {
      sessionStorage.removeItem(storageKey);
    }
    setRestored(true);
  }, [storageKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!restored) return;
    sessionStorage.setItem(storageKey, JSON.stringify({ stage, answers } satisfies Saved));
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
    stage === "overall" ? 20 : stage === "physical" ? 40 : stage === "battery" ? 50 : stage === "functional" ? 65 : stage === "warranty" ? 80 : 100;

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
                Step {stageIndex + 1} of {STAGES.length} · {STAGES[stageIndex].label} condition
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
            eyebrow="All 4 questions · answer each one"
            title="Overall condition"
            help="Read all four questions and select Yes or No for each. You can answer everything on this screen without moving through separate pages."
          >
            <div className="grid gap-4">
              {OVERALL_QUESTIONS.map(([question, help], index) => (
                <fieldset key={question} className="rounded-card border border-line bg-surface p-4 sm:p-5">
                  <legend className="px-1 text-base font-bold text-ink">{index + 1}. {question}</legend>
                  <p className="mt-1 text-sm text-muted">{help}</p>
                  <div className="mt-3 grid max-w-sm grid-cols-2 gap-3">
                    {(["Yes", "No"] as const).map((answer) => (
                      <OptionCard
                        key={answer}
                        selected={answers.overall.find((item) => item.index === index)?.answer === answer}
                        onClick={() => update({ overall: [...answers.overall.filter((item) => item.index !== index), { index, answer }].sort((a, b) => a.index - b.index) })}
                        className="min-h-12 justify-center text-base"
                      >
                        {answer}
                      </OptionCard>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <NavRow
              nextLabel="Continue to physical condition"
              disabled={answers.overall.length !== 4}
              onNext={() => go("physical")}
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
              onBack={() => go("overall")}
              nextLabel={
                PHYSICAL_GROUPS.every((g) => answers.physical[g.key])
                  ? "Continue to functional issues"
                  : "Answer every section to continue"
              }
              disabled={!PHYSICAL_GROUPS.every((g) => answers.physical[g.key])}
              onNext={() => go(device.brand.toLowerCase() === "apple" || device.model.toLowerCase().includes("iphone") ? "battery" : "functional")}
            />
          </Question>
        )}

        {stage === "battery" && (
          <Question
            headingRef={headingRef}
            eyebrow="iPhone battery condition"
            title="What is your iPhone battery health?"
            help="Enter the battery health percentage shown in iPhone Settings → Battery → Battery Health. If it is 83% or below, Battery Issue will be included automatically."
          >
            <div className="max-w-xs">
              <label htmlFor="battery-health" className="mb-2 block text-sm font-semibold text-ink">Battery health (%)</label>
              <div className="relative">
                <input
                  id="battery-health"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  step={1}
                  placeholder="Example: 87"
                  value={answers.batteryHealth}
                  onChange={(event) => {
                    const value = event.target.value;
                    const valid = /^\\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= 100;
                    update({
                      batteryHealth: value,
                      functional: valid && Number(value) <= 83
                        ? [...new Set([...answers.functional, "battery"])]
                        : answers.functional.filter((key) => key !== "battery"),
                    });
                  }}
                  className={inputClass}
                  aria-describedby="battery-health-note"
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">%</span>
              </div>
              <p id="battery-health-note" className="mt-2 text-xs text-muted">Enter a whole number from 1 to 100.</p>
            </div>
            <NavRow onBack={() => go("physical")} nextLabel="Continue to functional & accessories" disabled={!/^\\d{1,3}$/.test(answers.batteryHealth) || Number(answers.batteryHealth) < 1 || Number(answers.batteryHealth) > 100} onNext={() => go("functional")} />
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
              onBack={() => go(device.brand.toLowerCase() === "apple" || device.model.toLowerCase().includes("iphone") ? "battery" : "physical")}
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
              nextLabel="Show my best price"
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
          <Offer headingRef={headingRef} device={device} answers={answers} />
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
  | { status: "ready"; price: number; upto: number | null; requestId: string }
  | { status: "error"; message: string };

function Offer({
  headingRef,
  device,
  answers,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  device: Device;
  answers: Answers;
}) {
  const [state, setState] = useState<OfferState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const submitted = useRef(false);

  useEffect(() => {
    if (submitted.current) return;
    submitted.current = true;
    const controller = new AbortController();
    fetch("/api/admin/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceDetails: { brand: device.brand, model: device.model, storage: device.storage, area: device.area, pincode: device.pin, city: "Bengaluru" },
        evaluationSummary: buildSummary(answers),
      }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.message || "Your sell request could not be submitted.");
        setState({
          status: "ready",
          price: Number(result.request.quoted_price),
          upto: result.request.get_upto == null ? null : Number(result.request.get_upto),
          requestId: String(result.request.request_id),
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [device, answers, attempt]);

  return (
    <section className="animate-rise">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-wine-600">Your offer</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-2xl font-extrabold outline-none sm:text-3xl">
        Your {device.model} sell request has been submitted
      </h1>
      {state.status === "loading" && <Skeleton className="mt-6 h-48" />}
      {state.status === "error" && <Alert tone="danger" className="mt-6 flex flex-wrap items-center justify-between gap-3"><span>{state.message}</span><Button variant="secondary" onClick={() => { submitted.current = false; setState({ status: "loading" }); setAttempt((value) => value + 1); }}>Try again</Button></Alert>}
      {state.status === "ready" && (
        <div className="mt-6 overflow-hidden rounded-card bg-night text-white">
          <div className="p-6 sm:p-8">
            {state.upto != null && <p className="text-sm text-white/65">Get up to {formatINR(state.upto)}</p>}
            <p className="mt-2 text-sm font-semibold text-white/80">Your best price</p>
            <p className="mt-1 font-display text-5xl font-extrabold tracking-tight text-white sm:text-6xl">{formatINR(state.price)}</p>
            <p className="mt-4 text-sm text-white/70">Our team will contact you to arrange your free doorstep pickup. The final amount is confirmed after inspection.</p>
            <p className="mt-4 text-xs text-white/55">Request ID: {state.requestId}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Summary({ device, answers, stage }: { device: Device; answers: Answers; stage: Stage }) {
  const fault = hasFault(answers);
  const reached = (s: Stage) => {
    const order: Stage[] = ["overall", "physical", "battery", "functional", "warranty", "auth", "offer"];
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
              title="Battery health"
              value={answers.batteryHealth ? `${answers.batteryHealth}%` : "Not applicable"}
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
