/* eslint-disable @next/next/no-img-element -- catalogue images come from admin-entered URLs on any host */
import { cn } from "@/lib/cn";

export function PhoneImage({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  if (!src) {
    return (
      <div aria-hidden className={cn("grid place-items-center text-wine-300", className)}>
        <svg viewBox="0 0 48 80" className="h-3/4 w-auto" fill="none" stroke="currentColor" strokeWidth="2.5">
          <rect x="4" y="2" width="40" height="76" rx="8" />
          <path d="M19 9h10" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={cn("object-contain", className)} />;
}
