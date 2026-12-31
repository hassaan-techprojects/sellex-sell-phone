import Link from "next/link";
import { cn } from "@/lib/cn";

const STEPS = ["Brand", "Model", "Variant", "Price", "Condition", "Offer"];

type Crumb = { label: string; href?: string };

// Breadcrumbs plus a compact step indicator shown at the top of every sell page.
export function FlowHeader({ step, crumbs }: { step: number; crumbs: Crumb[] }) {
  return (
    <div className="border-b border-line bg-canvas">
      <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
            <li>
              <Link href="/" className="hover:text-wine-700">Home</Link>
            </li>
            {crumbs.map((c) => (
              <li key={c.label} className="flex items-center gap-1.5">
                <span aria-hidden>/</span>
                {c.href ? (
                  <Link href={c.href} className="hover:text-wine-700">{c.label}</Link>
                ) : (
                  <span aria-current="page" className="font-medium text-ink">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <ol className="mt-3 flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
          {STEPS.map((s, i) => (
            <li key={s} className="flex-1">
              <span className={cn("block h-1.5 rounded-full", i <= step ? "bg-wine-600" : "bg-line")} />
              <span className={cn("mt-1.5 hidden text-xs font-medium sm:block", i === step ? "text-wine-700" : "text-muted")}>{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
