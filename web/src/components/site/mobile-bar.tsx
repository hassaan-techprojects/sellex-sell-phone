"use client";

import { Home, IndianRupee, ListChecks, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/sell", label: "Sell", icon: IndianRupee },
  { href: "/account", label: "My requests", icon: ListChecks },
  { href: "/login", label: "Account", icon: UserRound },
];
const KEY = "sellex-last-phone";

// Phone-only bottom bar, plus a "continue" link to the last phone the visitor looked at.
export function MobileBar() {
  const pathname = usePathname() ?? "/";
  const parts = pathname.split("/").filter(Boolean);
  const [last, setLast] = useState<string | null>(null);

  useEffect(() => {
    const segments = pathname.split("/").filter(Boolean);
    try {
      if (segments[0] === "sell" && segments.length >= 3) localStorage.setItem(KEY, segments.slice(0, 3).join("/"));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is only readable after mount
      setLast(localStorage.getItem(KEY));
    } catch {}
  }, [pathname]);

  // The price and evaluation steps need the whole screen.
  if (parts[0] === "sell" && parts.length >= 4) return null;
  const model = last ? decodeURIComponent(last.split("/")[2] ?? "").replace(/-/g, " ") : "";

  return (
    <>
      {pathname === "/" && last && (
        <Link href={`/${last}`} className="fixed inset-x-4 bottom-20 z-30 rounded-full bg-wine-600 px-4 py-3 text-center text-sm font-semibold capitalize text-white shadow-lift md:inset-x-auto md:bottom-6 md:right-6">
          Continue selling: {model} →
        </Link>
      )}
      <div className="h-[calc(4rem+env(safe-area-inset-bottom))] bg-black md:hidden" aria-hidden />
      <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 bg-black pb-[env(safe-area-inset-bottom)] md:hidden">
        {ITEMS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={`flex h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold ${pathname === href ? "bg-wine-600 text-white" : "text-white/70"}`}>
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
