"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PhoneImage } from "@/components/sell/phone-image";
import { EmptyState } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";

type Model = { id: number; name: string; slug: string; image: string | null; series: string | null; storageCount: number; getUpto: number | null };

export function ModelPicker({ brandSlug, brandName, models }: { brandSlug: string; brandName: string; models: Model[] }) {
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState("All");

  const seriesList = useMemo(
    () => ["All", ...Array.from(new Set(models.map((m) => m.series).filter((s): s is string => Boolean(s))))],
    [models]
  );

  const visible = models.filter((m) => {
    const term = query.trim().toLowerCase();
    return (series === "All" || m.series === series) && (!term || m.name.toLowerCase().includes(term));
  });

  return (
    <div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <label htmlFor="model-search" className="sr-only">Search {brandName} models</label>
          <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="9" cy="9" r="6" />
            <path d="m14 14 4 4" strokeLinecap="round" />
          </svg>
          <input
            id="model-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${brandName} models`}
            className={cn(inputClass, "pl-11")}
          />
        </div>
        {seriesList.length > 2 && (
          <div role="group" aria-label="Filter by series" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
            {seriesList.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={series === s}
                onClick={() => setSeries(s)}
                className={cn(
                  "shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                  series === s ? "border-wine-600 bg-wine-600 text-white" : "border-line bg-surface text-ink hover:border-wine-300"
                )}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="mt-5 text-sm text-muted" aria-live="polite">
        {visible.length} {visible.length === 1 ? "model" : "models"}
      </p>

      {visible.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title={query ? `No ${brandName} models match “${query}”` : "No models in this series yet"}
            description="Check the spelling, try a shorter name like the model number, or clear the filters."
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSeries("All");
                }}
                className="text-sm font-semibold text-wine-600 hover:underline"
              >
                Clear search and filters
              </button>
            }
          />
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {visible.map((m) => (
            <li key={m.id}>
              <Link
                href={`/sell/${brandSlug}/${m.slug}`}
                className="group flex h-full flex-col items-center rounded-card border border-line bg-surface p-4 text-center transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-wine-300 hover:shadow-lift"
              >
                <PhoneImage src={m.image} alt="" className="h-32 w-full transition-transform duration-300 group-hover:scale-105" />
                <span className="mt-3 text-sm font-semibold text-ink">{m.name}</span>
                <span className="mt-1 text-xs text-muted">
                  {m.storageCount} {m.storageCount === 1 ? "variant" : "variants"}
                </span>
                {m.getUpto !== null && <span className="mt-2 text-sm font-extrabold text-wine-700">Get up to {formatINR(m.getUpto)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
