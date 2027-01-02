"use client";

import { Bell, LogOut, Mail, Phone, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { adminApi } from "./lib";
import type { Staff } from "./shell";

// Closes a popover on outside click or Escape.
function usePopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, root };
}

const iconButton = "relative grid size-10 place-items-center rounded-control text-ink hover:bg-wine-50";
const panel = "absolute right-0 top-[calc(100%+0.5rem)] z-50 rounded-card border border-line bg-surface text-ink shadow-lift";

type Note = { key: string; at: string; title: string; detail: string; href: string };
type Followup = { id: number; due_at: string; request_id: string; full_name: string };
type NewRequest = { id: number; request_id: string; full_name: string; created_at: string };

// Notifications come from real records: follow-ups due by today, and requests still marked New.
export function NotificationBell() {
  const { open, setOpen, root } = usePopover();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [seenAt, setSeenAt] = useState(0);

  const load = useCallback(async () => {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const [followups, requests] = await Promise.all([
      adminApi<{ followups: Followup[] }>("/followups?status=PENDING").catch(() => ({ followups: [] })),
      adminApi<{ applications: NewRequest[] }>("/applications?status=New").catch(() => ({ applications: [] })),
    ]);
    const due = followups.followups
      .filter((f) => new Date(f.due_at) <= endOfToday)
      .map((f) => ({
        key: `f${f.id}`,
        at: f.due_at,
        title: new Date(f.due_at) < new Date() ? "Call overdue" : "Call due today",
        detail: `${f.full_name} · ${f.request_id}`,
        href: "/admin/follow-ups",
      }));
    const fresh = requests.applications.slice(0, 10).map((a) => ({
      key: `a${a.id}`,
      at: a.created_at,
      title: "New sell request",
      detail: `${a.full_name} · ${a.request_id}`,
      href: `/admin/orders/${a.id}`,
    }));
    setNotes([...due, ...fresh].sort((x, y) => +new Date(y.at) - +new Date(x.at)));
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 120_000);
    const seen = setTimeout(() => setSeenAt(Number(localStorage.getItem("sellex-admin-notes-seen") || 0)), 0);
    return () => {
      clearTimeout(first);
      clearTimeout(seen);
      clearInterval(t);
    };
  }, [load]);

  const unread = (notes ?? []).filter((n) => +new Date(n.at) > seenAt).length;

  const toggle = () => {
    if (!open) {
      const now = Date.now();
      localStorage.setItem("sellex-admin-notes-seen", String(now));
      setSeenAt(now);
      load();
    }
    setOpen(!open);
  };

  return (
    <div ref={root} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className={iconButton}>
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[0.65rem] font-bold leading-5 text-white" aria-hidden>
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className={cn(panel, "w-[min(22rem,calc(100vw-2rem))]")}>
          <p className="border-b border-line px-4 py-3 font-semibold">Notifications</p>
          {notes === null ? (
            <p className="px-4 py-6 text-sm text-muted">Loading…</p>
          ) : notes.length ? (
            <ul className="max-h-96 overflow-y-auto py-1">
              {notes.map((n) => (
                <li key={n.key}>
                  <Link href={n.href} onClick={() => setOpen(false)} className="block px-4 py-2.5 hover:bg-canvas">
                    <span className="flex items-baseline justify-between gap-3">
                      <strong className="text-sm">{n.title}</strong>
                      <small className="shrink-0 text-xs text-muted">{new Date(n.at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</small>
                    </span>
                    <span className="block truncate text-sm text-muted">{n.detail}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted">You&apos;re all caught up. No follow-ups due and no new requests.</p>
          )}
        </div>
      )}
    </div>
  );
}

export function StaffAvatar({ staff, className }: { staff: Pick<Staff, "full_name" | "photo">; className?: string }) {
  return staff.photo ? (
    // Photos are small data URLs stored with the account.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={staff.photo} alt="" className={cn("shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span className={cn("grid shrink-0 place-items-center rounded-full bg-wine-600 font-bold text-white", className)} aria-hidden>
      {staff.full_name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-center justify-center gap-2 text-sm text-muted">
      {icon}
      <span className="truncate">{children}</span>
    </p>
  );
}

export function ProfileMenu({ staff, onSignOut }: { staff: Staff; onSignOut: () => void }) {
  const { open, setOpen, root } = usePopover();
  return (
    <div ref={root} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Your profile" className="flex items-center gap-2 rounded-full focus-visible:ring-4 focus-visible:ring-wine-100 sm:border sm:border-line sm:py-0.5 sm:pl-0.5 sm:pr-3">
        <StaffAvatar staff={staff} className="size-10 text-sm" />
        <span className="hidden text-left leading-tight sm:block">
          <strong className="block max-w-36 truncate text-sm text-ink">{staff.full_name}</strong>
          <small className="text-xs text-muted">{staff.role === "ADMIN" ? "Admin" : "Analyst"}</small>
        </span>
      </button>
      {open && (
        <div className={cn(panel, "w-72 p-5 text-center")}>
          <StaffAvatar staff={staff} className="mx-auto size-20 text-2xl" />
          <p className="mt-3 font-display text-lg font-bold">{staff.full_name}</p>
          <p className="text-xs font-semibold text-wine-600">{staff.role === "ADMIN" ? "Admin" : "Analyst"}</p>
          <div className="mt-3 grid gap-1">
            <Line icon={<Phone className="size-4 shrink-0" aria-hidden />}>{staff.mobile_number || "No phone number added"}</Line>
            <Line icon={<Mail className="size-4 shrink-0" aria-hidden />}>{staff.email}</Line>
          </div>
          <div className="mt-5 grid gap-2">
            <Link
              href="/admin/profile"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-control border border-line text-sm font-semibold hover:bg-wine-50"
            >
              <UserRound className="size-4" aria-hidden /> Profile
            </Link>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-control bg-wine-600 text-sm font-semibold text-white hover:bg-wine-700"
            >
              <LogOut className="size-4" aria-hidden /> Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
