"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { adminApi } from "./lib";

type App = { id: number; request_id: string; full_name: string; mobile_number?: string; request_status: string; device_details?: { brand?: string; model?: string } };
const PAGES = ["orders", "crm", "follow-ups", "catalogue", "reports", "inventory", "finance", "users", "profile"];

// Quick search (Ctrl+K), adapted from the HoverUp CRM command palette.
export function CommandSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [apps, setApps] = useState<App[] | null>(null);
  const [error, setError] = useState("");

  const open = () => {
    setQuery("");
    setError("");
    dialog.current?.showModal();
    adminApi<{ applications: App[] }>("/applications")
      .then((d) => setApps(d.applications))
      .catch((e: Error) => setError(e.message));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!dialog.current?.open) open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };
  const q = query.trim().toLowerCase();
  const found = (apps ?? []).filter((a) => [a.full_name, a.mobile_number, a.request_id, a.device_details?.brand, a.device_details?.model].join(" ").toLowerCase().includes(q)).slice(0, 8);
  const pages = PAGES.filter((p) => q && p.includes(q));
  const row = "block w-full rounded-control px-3 py-2.5 text-left text-sm hover:bg-wine-50";

  return (
    <>
      <button type="button" onClick={open} aria-label="Search (Ctrl+K)" className="flex h-10 items-center gap-2 rounded-control border border-line px-3 text-sm text-muted hover:bg-wine-50">
        <Search className="size-4" aria-hidden />
        <span className="hidden lg:inline">Search · Ctrl K</span>
      </button>
      <dialog ref={dialog} className="mx-auto mt-[10vh] w-[min(36rem,92vw)] rounded-card border border-line bg-surface p-3 text-ink shadow-lift backdrop:bg-black/50">
        <form method="dialog" className="flex gap-2">
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Name, phone, model or request ID" className="min-w-0 flex-1 rounded-control border border-line bg-transparent px-3 py-2" />
          <button className="rounded-control px-3 text-sm font-semibold">Close</button>
        </form>
        <div className="mt-2 max-h-[55vh] overflow-y-auto">
          {pages.map((p) => (
            <button key={p} type="button" className={`${row} capitalize`} onClick={() => go(`/admin/${p}`)}>Open {p}</button>
          ))}
          {error ? <p className="p-3 text-sm">{error}</p> : apps === null ? <p className="p-3 text-sm text-muted">Loading…</p> : found.length === 0 ? <p className="p-3 text-sm text-muted">No matching applications.</p> : found.map((a) => (
            <button key={a.id} type="button" className={row} onClick={() => go(`/admin/orders/${a.id}`)}>
              <strong>{a.full_name}</strong> · {a.device_details?.brand} {a.device_details?.model}
              <span className="block text-xs text-muted">{a.request_id} · {a.mobile_number} · {a.request_status}</span>
            </button>
          ))}
        </div>
      </dialog>
    </>
  );
}
