import { FAQS } from "@/data/site";

// Native <details> keeps the answers keyboard-accessible and crawlable.
export function FaqList() {
  return (
    <div className="divide-y divide-line rounded-card border border-line bg-surface">
      {FAQS.map((item) => (
        <details key={item.q} className="group px-5 py-1 sm:px-6">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-semibold lg:py-[clamp(0.6rem,2svh,1rem)] text-ink [&::-webkit-details-marker]:hidden">
            {item.q}
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-full bg-wine-50 text-wine-600 transition-transform duration-200 group-open:rotate-45"
            >
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M8 3v10M3 8h10" />
              </svg>
            </span>
          </summary>
          <p className="pb-5 pr-10 text-sm leading-relaxed text-muted sm:text-base">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
