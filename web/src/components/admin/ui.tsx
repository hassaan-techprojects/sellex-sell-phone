"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

// Shared building blocks for every admin screen.

export function Panel({
  eyebrow,
  title,
  description,
  actions,
  className,
  children,
}: {
  eyebrow?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={cn("rounded-card border border-line bg-surface p-5 shadow-card sm:p-6", className)}>
      {(title || actions) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {eyebrow && <p className="text-xs font-semibold text-wine-600">{eyebrow}</p>}
            {title && <h2 className="mt-1 font-display text-xl font-bold text-ink">{title}</h2>}
            {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnTone = "primary" | "secondary" | "danger" | "ghost";
const btnTones: Record<BtnTone, string> = {
  primary: "bg-wine-600 text-white hover:bg-wine-700",
  secondary: "border border-line bg-surface text-ink hover:border-wine-300 hover:bg-wine-50",
  danger: "border border-danger/30 bg-danger-soft text-danger hover:bg-danger hover:text-white",
  ghost: "text-wine-600 hover:bg-wine-50",
};
const btnBase =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-control px-3.5 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wine-600";

export function Btn({ tone = "secondary", className, type = "button", ...props }: ComponentProps<"button"> & { tone?: BtnTone }) {
  return <button type={type} className={cn(btnBase, btnTones[tone], className)} {...props} />;
}

export function BtnLink({ tone = "secondary", className, ...props }: ComponentProps<typeof Link> & { tone?: BtnTone }) {
  return <Link className={cn(btnBase, btnTones[tone], className)} {...props} />;
}

export const inputClass =
  "min-h-10 w-full rounded-control border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 focus:border-wine-500 focus:outline-none focus:ring-2 focus:ring-wine-200";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(inputClass, "pr-8", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "min-h-24 py-2", className)} {...props} />;
}

export function Label({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("grid gap-1.5 text-sm font-medium text-text", className)}>
      {label}
      {children}
    </label>
  );
}

export function FormGrid({ className, ...props }: ComponentProps<"form">) {
  return <form className={cn("grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4", className)} {...props} />;
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-control border border-dashed border-line bg-canvas px-4 py-8 text-center text-sm text-muted">
      <div>{children}</div>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="grid gap-2" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-10 animate-pulse rounded-control bg-canvas" />
      ))}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
      <span>{message}</span>
      {onRetry && (
        <Btn tone="secondary" onClick={onRetry}>
          Try again
        </Btn>
      )}
    </div>
  );
}

// Table with a header row. `rows` are already-rendered <tr> elements.
export function DataTable({ headers, children, empty = "No records found." }: { headers: ReactNode[]; children: ReactNode[]; empty?: ReactNode }) {
  if (!children.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto rounded-control border border-line">
      <table className="w-full min-w-max border-collapse text-left text-sm">
        <thead className="bg-night text-xs font-semibold text-white">
          <tr>
            {headers.map((h, i) => (
              <th key={i} scope="col" className="px-3 py-3 font-semibold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle [&_tr:hover]:bg-canvas">{children}</tbody>
      </table>
    </div>
  );
}

export function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-control border border-line bg-canvas px-3 py-2">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 text-sm font-medium break-words text-ink">{value === null || value === undefined || value === "" ? "—" : value}</div>
    </div>
  );
}

export function DetailGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

export function StatusPill({ children }: { children: ReactNode }) {
  return <span className="inline-flex rounded-full bg-wine-100 px-2.5 py-0.5 text-xs font-semibold text-wine-700">{children}</span>;
}

// Coloured count tile for an order status.
export function StatusTile({ label, count, color, href, onClick, active }: { label: string; count: number | string; color: string; href?: string; onClick?: () => void; active?: boolean }) {
  const cls = cn(
    "flex min-h-16 flex-col justify-between rounded-control border bg-surface px-3 py-2.5 text-left transition-shadow hover:shadow-lift",
    active ? "border-transparent text-white" : "border-line",
  );
  const style = active ? { background: color } : undefined;
  const inner = (
    <>
      <span className={cn("text-xs font-semibold", active ? "text-white/85" : "text-muted")}>{label}</span>
      <strong className="font-display text-xl">{count}</strong>
    </>
  );
  return href ? (
    <Link href={href} className={cls} style={style}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} style={style} aria-pressed={active}>
      {inner}
    </button>
  );
}

export function StatCard({ label, value, hint, href }: { label: string; value: ReactNode; hint?: string; href?: string }) {
  const inner = (
    <>
      <span className="text-xs font-semibold text-muted">{label}</span>
      <strong className="mt-0.5 block font-display text-xl text-ink">{value}</strong>
      {hint && <small className="block text-[0.7rem] text-muted">{hint}</small>}
    </>
  );
  const cls = "rounded-control border border-line bg-surface px-3.5 py-3 shadow-card";
  return href ? (
    <Link href={href} className={cn(cls, "transition-shadow hover:shadow-lift")}>
      {inner}
    </Link>
  ) : (
    <article className={cls}>{inner}</article>
  );
}

export function Tabs({ items }: { items: { label: string; href: string; active: boolean }[] }) {
  return (
    <div className="inline-flex gap-1 rounded-control border border-line bg-canvas p-1">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn("rounded-[0.6rem] px-4 py-2 text-sm font-semibold", t.active ? "bg-wine-600 text-white" : "text-muted hover:text-ink")}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
