"use client";

import { useState } from "react";
import { BENGALURU_PINS } from "@/data/bengaluru-pins";

// Answers "do you pick up from me?" from the same PIN list the sell flow uses.
export function PickupChecker() {
  const [pin, setPin] = useState("");
  const complete = /^\d{6}$/.test(pin);
  const areas = complete ? BENGALURU_PINS[pin] : undefined;

  return (
    <div>
      <label htmlFor="pickup-pin" className="text-sm font-semibold text-ink">
        Your PIN code
      </label>
      <input
        id="pickup-pin"
        inputMode="numeric"
        autoComplete="postal-code"
        maxLength={6}
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="560034"
        aria-describedby="pickup-result"
        className="mt-2 w-full max-w-xs rounded-2xl border-2 border-line bg-surface px-5 py-3 font-display text-3xl font-bold tracking-[0.12em] text-ink outline-none placeholder:text-line focus:border-wine-600"
      />
      <div id="pickup-result" aria-live="polite" className="mt-4 min-h-24">
        {!complete && (
          <p className="text-sm text-muted">Type all 6 digits to check. Pickup covers Bengaluru Urban.</p>
        )}
        {complete && areas && (
          <div className="animate-fade rounded-3xl bg-success-soft p-4">
            <p className="font-semibold text-success">Yes, we pick up in {pin}.</p>
            <p className="mt-1 text-sm text-text">
              {areas.slice(0, 4).join(", ")}
              {areas.length > 4 && ` and ${areas.length - 4} more ${areas.length - 4 === 1 ? "area" : "areas"}`}
            </p>
          </div>
        )}
        {complete && !areas && (
          <div className="animate-fade rounded-3xl bg-warning-soft p-4">
            <p className="font-semibold text-warning">We don’t pick up from {pin} yet.</p>
            <p className="mt-1 text-sm text-text">Doorstep pickup covers Bengaluru Urban PIN codes for now.</p>
          </div>
        )}
      </div>
    </div>
  );
}
