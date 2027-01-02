"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, inputClass } from "@/components/ui/field";
import { Alert } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

type Mode = "register" | "login";
type Errors = Partial<Record<"fullName" | "mobile" | "email" | "password" | "identifier", string>>;

// Inline sign-up / sign-in so customers don't lose their evaluation.
export function AuthPanel({
  onSignedIn,
  initialMode = "register",
  title,
  description,
}: {
  onSignedIn: () => void;
  initialMode?: Mode;
  title?: string;
  description?: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const next: Errors = {};

    if (mode === "register") {
      if ((data.fullName || "").trim().length < 2) next.fullName = "Enter your full name.";
      if (!/^[6-9]\d{9}$/.test((data.mobile || "").trim())) next.mobile = "Enter a valid 10-digit Indian mobile number.";
      if (!/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test((data.email || "").trim())) next.email = "Enter a valid Gmail address (ending in @gmail.com).";
      if ((data.password || "").length < 8 || (data.password || "").length > 72) next.password = "Use 8 to 72 characters.";
    } else {
      if (!(data.identifier || "").trim()) next.identifier = "Enter your Gmail or phone number.";
      if (!data.password) next.password = "Enter your password.";
    }
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) {
      const first = Object.keys(next)[0];
      document.getElementById(`auth-${first}`)?.focus();
      return;
    }

    setBusy(true);
    try {
      const body =
        mode === "register"
          ? {
              fullName: data.fullName.trim(),
              mobileNumber: `+91${data.mobile.trim()}`,
              email: data.email.trim(),
              password: data.password,
              confirmPassword: data.password,
              city: "Bengaluru",
            }
          : { identifier: data.identifier.trim(), password: data.password };
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || result.success === false) throw new Error(result.message || "Something went wrong. Please try again.");
      // One sign-in for everyone: staff go to the admin, customers carry on.
      if (result.role && result.role !== "CUSTOMER") {
        // Full page load so the admin starts fresh with the new sign-in.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/admin");
        return;
      }
      onSignedIn();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const switchTo = (next: Mode) => {
    setMode(next);
    setErrors({});
    setFormError(null);
  };

  const invalid = (k: keyof Errors) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `auth-${k}-error` } : {});

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="grid grid-cols-2 gap-1 rounded-full bg-canvas p-1" role="group" aria-label="Account">
        {(["login", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => switchTo(m)}
            aria-pressed={mode === m}
            className={cn(
              "min-h-9 rounded-full text-[0.8rem] font-semibold transition-colors",
              mode === m ? "bg-wine-600 text-white shadow-card" : "text-muted hover:text-ink",
            )}
          >
            {m === "login" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <h2 className="mt-5 font-display text-[1.6rem] font-extrabold leading-tight tracking-tight text-ink">
        {mode === "register" ? "Create your SellEx account" : (title ?? "Sign in to SellEx")}
      </h2>
      <p className="mt-1 text-[0.8rem] text-muted">
        {mode === "register"
          ? "Takes under a minute. We only use your number to arrange pickup."
          : (description ?? "Your answers are saved. Sign in to see your offer and book a pickup.")}
      </p>

      <form onSubmit={submit} noValidate className="mt-5 space-y-3 [&_label]:text-[0.8rem] [&_input]:text-sm">
        {mode === "register" ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field id="auth-fullName" label="Full name" error={errors.fullName}>
              <Input className="min-h-11" id="auth-fullName" name="fullName" autoComplete="name" {...invalid("fullName")} />
            </Field>
            <Field id="auth-mobile" label="Mobile number" error={errors.mobile}>
              <div className={cn(inputClass, "flex min-h-11 items-center gap-2 p-0 pl-4 text-sm focus-within:border-wine-500 focus-within:ring-4 focus-within:ring-wine-100 has-[input[aria-invalid=true]]:border-danger")}>
                <span className="text-muted">+91</span>
                <input
                  id="auth-mobile"
                  name="mobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  autoComplete="tel-national"
                  className="min-h-11 flex-1 bg-transparent pr-4 outline-none"
                  {...invalid("mobile")}
                />
              </div>
            </Field>
            <div className="sm:col-span-2">
              <Field id="auth-email" label="Gmail address" error={errors.email}>
                <Input className="min-h-11" id="auth-email" name="email" type="email" autoComplete="email" placeholder="you@gmail.com" {...invalid("email")} />
              </Field>
            </div>
          </div>
        ) : (
          <Field id="auth-identifier" label="Gmail or phone number" error={errors.identifier}>
            <Input className="min-h-11" id="auth-identifier" name="identifier" autoComplete="username" placeholder="you@gmail.com or 98xxxxxxxx" {...invalid("identifier")} />
          </Field>
        )}
        <Field id="auth-password" label="Password" error={errors.password} hint={mode === "register" ? "At least 8 characters." : undefined}>
          <div className="relative">
            <Input
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              className="min-h-11 pr-20"
              {...invalid("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-3 py-1.5 text-xs font-semibold text-wine-600 hover:bg-wine-50"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </Field>

        {formError && <Alert tone="danger">{formError}</Alert>}

        <Button type="submit" size="md" className="mt-1 w-full bg-wine-700 text-white transition-colors hover:bg-wine-800" disabled={busy}>
          {busy ? (mode === "register" ? "Creating account…" : "Signing in…") : mode === "register" ? "Create account and continue" : "Sign in and continue"}
        </Button>
      </form>

      <p className="mt-5 text-center text-[0.8rem] text-muted">
        {mode === "register" ? "Already have an account?" : "New to SellEx?"}{" "}
        <button
          type="button"
          onClick={() => switchTo(mode === "register" ? "login" : "register")}
          className="font-semibold text-wine-600 hover:underline"
        >
          {mode === "register" ? "Sign in" : "Create an account"}
        </button>
      </p>
    </div>
  );
}
