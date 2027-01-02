"use client";

import { CommandSearch } from "./command-search";
import {
  CalendarClock, ChartColumn, ClipboardList, Handshake, History, LayoutDashboard, LogOut, Menu,
  Package, PanelLeftClose, PanelLeftOpen, UserCog, ShieldCheck, ShoppingBag, Smartphone, ToggleLeft,
  Users, UserSearch, Wallet, X, type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { NotificationBell, ProfileMenu } from "./header-tools";
import { adminApi } from "./lib";

export type Staff = { id: number; full_name: string; email: string; role: "ADMIN" | "ANALYST"; photo?: string | null; mobile_number?: string | null };

type AdminContext = {
  staff: Staff;
  isAdmin: boolean;
  notify: (message: string, error?: boolean) => void;
  refreshKey: number;
  setStaff: (staff: Staff) => void;
};

const Ctx = createContext<AdminContext | null>(null);

export function useAdmin() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAdmin must be used inside the admin shell.");
  return ctx;
}

type NavItem = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean };

// Sidebar, in the same order as the old admin.
// Sidebar groups, each under its own heading.
type NavGroup = { label?: string; items: NavItem[] };
const NAV_GROUPS: NavGroup[] = [
  { items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Sales",
    items: [
      { href: "/admin/orders", label: "Sell Orders", icon: ClipboardList },
      { href: "/admin/crm", label: "Sell Visitors", icon: UserSearch },
      { href: "/admin/follow-ups", label: "Calls & tasks", icon: CalendarClock },
      { href: "/admin/users", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Stock & money",
    items: [
      { href: "/admin/purchases", label: "Purchases", icon: ShoppingBag },
      { href: "/admin/inventory", label: "Inventory", icon: Package },
      { href: "/admin/finance", label: "Finance & Profit", icon: Wallet },
      { href: "/admin/partners", label: "Partners", icon: Handshake },
    ],
  },
  {
    items: [
      { href: "/admin/catalogue", label: "Catalogue & Prices", icon: Smartphone },
      { href: "/admin/reports", label: "Reports", icon: ChartColumn },
    ],
  },
  {
    label: "Settings",
    items: [
      { href: "/admin/settings", label: "Admin users", icon: UserCog, adminOnly: true },
      { href: "/admin/permissions", label: "Permissions", icon: ShieldCheck, adminOnly: true },
      { href: "/admin/statuses", label: "Order statuses", icon: ToggleLeft },
      { href: "/admin/activity", label: "Activity logs", icon: History, adminOnly: true },
    ],
  },
];
const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

const TITLES: Record<string, string> = Object.fromEntries(NAV.map((n) => [n.href, n.label]));
TITLES["/admin/orders"] = "Orders Management";
TITLES["/admin/profile"] = "My profile";
TITLES["/admin/crm"] = "Sell Visitors";
TITLES["/admin/follow-ups"] = "Calls & tasks";

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return now;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/admin";
  const [staff, setStaff] = useState<Staff | null>(null);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  // Pages reload their own data; kept so pages can still list it as a dependency.
  const refreshKey = 0;
  const [collapsed, setCollapsed] = useState(false);
  // The phone menu is open for one page only; moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const mobileOpen = openOn === pathname;
  const setMobileOpen = (open: boolean | ((o: boolean) => boolean)) =>
    setOpenOn((current) => ((typeof open === "function" ? open(current === pathname) : open) ? pathname : null));
  const now = useClock();

  // Only signed-in staff may stay; everyone else goes to the shared login page.
  useEffect(() => {
    adminApi<{ staff: Staff }>("/me")
      .then((d) => setStaff(d.staff))
      .catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    window.setTimeout(() => setToast(null), 5500);
  }, []);

  const signOut = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } finally {
      router.replace("/login");
    }
  };

  const value = useMemo(
    () => (staff ? { staff, isAdmin: staff.role === "ADMIN", notify, refreshKey, setStaff } : null),
    [staff, notify, refreshKey],
  );

  if (!value) {
    return (
      <div className="grid min-h-svh place-items-center bg-canvas text-sm text-muted" role="status">
        Checking your staff sign-in…
      </div>
    );
  }

  const title = /^\/admin\/orders\/[^/]+$/.test(pathname) ? "Order details" : /^\/admin\/crm\/[^/]+$/.test(pathname) ? "Lead details" : (TITLES[pathname] ?? TITLES[`/admin/${pathname.split("/")[2]}`] ?? "Dashboard");

  return (
    <Ctx.Provider value={value}>
      <div className="flex min-h-svh bg-canvas text-text">
        {mobileOpen && (
          <button type="button" aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setMobileOpen(false)} />
        )}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-black text-white transition-[width,transform] duration-200 md:sticky md:top-0 md:h-svh md:translate-x-0",
            mobileOpen ? "translate-x-0" : "-translate-x-full",
            collapsed ? "md:w-20" : "md:w-64",
          )}
          aria-label="Admin navigation"
        >
          <Link href="/" className="flex h-16 shrink-0 items-center px-5">
            <Image src="/images/logo.jpg" alt="SellEx" width={128} height={30} className="h-7 w-auto" />
          </Link>
          <Suspense>
            <Nav pathname={pathname} isAdmin={value.isAdmin} collapsed={collapsed} />
          </Suspense>
          {/* Signed-in staff member, with sign out beside the name. */}
          <div className={cn("mt-auto flex items-center gap-3 border-t border-white/10 py-3", collapsed ? "justify-center px-2" : "px-4")}>
            {value.staff.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={value.staff.photo} alt="" className="size-9 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wine-600 font-bold">{value.staff.full_name.slice(0, 1).toUpperCase()}</span>
            )}
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-sm">{value.staff.full_name}</strong>
              <small className="text-xs text-white/60">{value.staff.role}</small>
            </div>
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
              className="grid size-9 shrink-0 place-items-center rounded-control text-white/75 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="size-4" aria-hidden />
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center gap-3 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur sm:px-6">
            <button
              type="button"
              className="grid size-10 place-items-center rounded-control border border-line hover:bg-wine-50"
              aria-label={mobileOpen || !collapsed ? "Close navigation" : "Open navigation"}
              onClick={() => (window.matchMedia("(min-width: 768px)").matches ? setCollapsed((c) => !c) : setMobileOpen((o) => !o))}
            >
              <span className="md:hidden">{mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}</span>
              <span className="hidden md:inline">{collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}</span>
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-xl font-bold text-ink sm:text-2xl">{title}</h1>
              {now && (
                <p className="text-xs text-muted">
                  {now.toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
                </p>
              )}
            </div>
            {now && <span className="hidden text-sm tabular-nums text-muted sm:inline">{now.toLocaleTimeString("en-IN")}</span>}
            <div className="flex items-center gap-2">
              <NotificationBell />
              <ThemeToggle className="rounded-control text-ink hover:bg-wine-50" />
              <ProfileMenu staff={value.staff} onSignOut={signOut} />
            </div>
            <CommandSearch />
          </header>
          {toast && (
            <div
              role="status"
              className={cn(
                "fixed right-4 bottom-4 z-50 max-w-sm rounded-control px-4 py-3 text-sm font-medium shadow-lift",
                toast.error ? "bg-danger-soft text-danger" : "bg-wine-100 text-wine-800",
              )}
            >
              {toast.text}
            </div>
          )}
          <main className="grid grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6">
            <Suspense fallback={<div className="h-40 animate-pulse rounded-card bg-surface" />}>{children}</Suspense>
          </main>
        </div>
      </div>
    </Ctx.Provider>
  );
}

function Nav({ pathname, isAdmin, collapsed }: { pathname: string; isAdmin: boolean; collapsed: boolean }) {

  return (
    <nav className={cn("flex-1 overflow-y-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", collapsed ? "px-2" : "px-3")} aria-label="Sections">
      {NAV_GROUPS.map((group, gi) => {
        const items = group.items.filter((n) => isAdmin || !n.adminOnly);
        if (!items.length) return null;
        return (
          <div key={gi} className={cn(gi > 0 && "mt-3")}>
            {group.label && !collapsed && <p className="mb-1 px-3 py-1.5 text-xs font-semibold text-white/50">{group.label}</p>}
            {(
      <ul className="grid gap-0.5">
        {items.map((item) => {
          const isActive = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
          const Icon = item.icon;
          const link = (
            <Link
              href={item.href}
              onClick={(event) => { if (isActive) { event.preventDefault(); window.location.reload(); } }}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-10 flex-1 items-center rounded-control text-sm font-medium transition-colors",
                collapsed ? "justify-center px-0" : "gap-3 px-3",
                isActive ? "bg-wine-600 text-white" : "text-white/75 hover:bg-white/5 hover:text-white",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
          );
          return <li key={item.href}>{link}</li>;
        })}
      </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

