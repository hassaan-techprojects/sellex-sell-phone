"use client";

import { useMemo, useState } from "react";
import { inputClass } from "@/components/ui/field";
import { BENGALURU_PINS } from "@/data/bengaluru-pins";
import { cn } from "@/lib/cn";

export type Pickup = { pin: string; area: string };

const RECORDS = Object.entries(BENGALURU_PINS).flatMap(([pin, areas]) => areas.map((area) => ({ pin, area })));

// Search Bengaluru Urban serviceable areas by PIN code or locality name.
export function LocationPicker({ value, onChange }: { value: Pickup | null; onChange: (p: Pickup) => void }) {
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term.length < 2) return [];
    return RECORDS.filter((r) => r.pin.startsWith(term) || r.area.toLowerCase().includes(term)).slice(0, 8);
  }, [query]);

  const searched = query.trim().length >= 2;

  return (
    <div>
      <label htmlFor="pickup-search" className="mb-1.5 block text-sm font-semibold text-ink">
        Pickup area in Bengaluru
      </label>
      <input
        id="pickup-search"
        type="text"
        inputMode="search"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Enter PIN code or area, e.g. 560034 or Koramangala"
        className={inputClass}
        aria-describedby="pickup-hint"
      />
      <p id="pickup-hint" className="mt-1.5 text-sm text-muted">
        We currently pick up across Bengaluru Urban.
      </p>

      {searched && (
        <ul className="mt-3 max-h-64 overflow-auto rounded-control border border-line" aria-label="Matching areas">
          {matches.length === 0 ? (
            <li className="px-4 py-3 text-sm text-muted">
              No serviceable area matches “{query.trim()}”. Check the PIN code, or try your locality name.
            </li>
          ) : (
            matches.map((r) => {
              const selected = value?.pin === r.pin && value.area === r.area;
              return (
                <li key={`${r.pin}-${r.area}`}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      onChange(r);
                      setQuery("");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 border-b border-line px-4 py-3 text-left text-sm last:border-0 hover:bg-wine-50",
                      selected && "bg-wine-50"
                    )}
                  >
                    <span className="font-medium text-ink">{r.area}</span>
                    <span className="text-muted">{r.pin}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}

      {value && (
        <p className="mt-3 flex items-center gap-2 rounded-control bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">
          <svg viewBox="0 0 16 16" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Pickup available: {value.area}, Bengaluru – {value.pin}
        </p>
      )}
    </div>
  );
}
