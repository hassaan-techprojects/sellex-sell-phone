import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

// Selectable card used for storage choices and evaluation answers.
export function OptionCard({
  selected,
  onClick,
  icon,
  children,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "group relative flex min-h-14 items-center gap-3 rounded-control border bg-surface px-4 py-3 text-left text-sm font-semibold transition-[border-color,background-color,box-shadow] duration-200",
        selected
          ? "border-wine-600 bg-wine-50 text-wine-800 shadow-[0_0_0_1px_var(--color-wine-600)]"
          : "border-line text-ink hover:border-wine-300 hover:bg-wine-50/50",
        className
      )}
    >
      {icon && <span className="shrink-0 text-wine-600">{icon}</span>}
      <span className="flex-1">{children}</span>
      <span
        aria-hidden
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors",
          selected ? "border-wine-600 bg-wine-600" : "border-line group-hover:border-wine-300"
        )}
      >
        {selected && (
          <svg viewBox="0 0 16 16" className="size-3 text-white" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    </button>
  );
}
