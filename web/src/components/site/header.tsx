"use client";

import { UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Container } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/sell", label: "Sell Phone" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#faq", label: "FAQ" },
];

type Account = { full_name: string } | null;

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<Account | undefined>(undefined);

  // Quiet session probe: signed-out visitors keep the Login link.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/session", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAccount(d?.authenticated ? d.customer : null))
      .catch(() => setAccount(null));
    return () => controller.abort();
  }, [pathname]);

  // Lock scrolling while the menu is open; links close it when tapped.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const firstName = account?.full_name?.split(" ")[0];

  return (
    <header className="sticky top-0 z-40 bg-black text-white">
      <Container className="flex h-16 items-center gap-2 md:gap-6">
        <Link href="/" className="shrink-0" aria-label="SellEx home">
          <Image src="/assets/images/logo.png" alt="SellEx" width={120} height={30} priority className="h-7 w-auto" />
        </Link>

        <nav aria-label="Main" className="hidden flex-1 md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : item.href === "/sell" && pathname.startsWith("/sell");
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "rounded-full px-3.5 py-2 text-sm font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white",
                      active && "text-white"
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {account === undefined ? (
            <span className="hidden h-9 w-24 sm:block" aria-hidden />
          ) : account ? (
            <Link href="/account" className="hidden max-w-44 truncate rounded-full px-3.5 py-2 text-sm font-medium text-white/85 hover:bg-white/10 sm:block">
              My account · {firstName}
            </Link>
          ) : (
            <Link href="/login" className="hidden rounded-full px-3.5 py-2 text-sm font-medium text-white/85 hover:bg-white/10 sm:block">
              Login / Sign up
            </Link>
          )}
          {account && (
            <Link href="/account" className="flex h-10 max-w-28 items-center gap-1.5 rounded-full border border-white/20 px-2.5 text-sm font-semibold sm:hidden">
              <UserRound className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{firstName}</span>
            </Link>
          )}
          <ThemeToggle className="rounded-full text-white/85 hover:bg-white/10 hover:text-white" />
          <span className="hidden sm:inline-flex">
            <Link href="/sell" className={buttonClass("primary", "md", "min-h-10 whitespace-nowrap")}>
              Sell Phone
            </Link>
          </span>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full hover:bg-white/10 md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </Container>

      {open && (
        <div id="mobile-menu" className="animate-fade border-t border-white/10 bg-black md:hidden">
          <Container className="flex flex-col gap-1 py-4">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className="rounded-control px-3 py-3 text-base font-medium hover:bg-white/10">
                {item.label}
              </Link>
            ))}
            <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-4">
              {account ? (
                <Link href="/account" onClick={() => setOpen(false)} className={buttonClass("secondary", "lg", "border-white/20 bg-transparent text-white hover:bg-white/10")}>
                  My account
                </Link>
              ) : (
                <Link href="/login" onClick={() => setOpen(false)} className={buttonClass("secondary", "lg", "border-white/20 bg-transparent text-white hover:bg-white/10")}>
                  Login / Sign up
                </Link>
              )}
              <Link href="/sell" onClick={() => setOpen(false)} className={buttonClass("primary", "lg")}>
                Sell Phone
              </Link>
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}

// Same size as the header, shown for a moment while the URL is read.
export function SiteHeaderFallback() {
  return (
    <header className="sticky top-0 z-40 bg-black text-white">
      <Container className="flex h-16 items-center">
        <Link href="/" aria-label="SellEx home">
          <Image src="/images/logo.jpg" alt="SellEx" width={120} height={30} priority className="h-7 w-auto" />
        </Link>
      </Container>
    </header>
  );
}
