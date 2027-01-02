"use client";

import { CalendarDays, KeyRound, LogOut, Mail, MapPin, Pencil, Phone, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert, Badge, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";

type Customer = { id: number; customer_id: string; full_name: string; mobile_number: string; email: string; city?: string | null; created_at: string };
type SellRequest = {
  request_id: string;
  device_details?: { brand?: string; model?: string; storage?: string; area?: string; pincode?: string };
  quoted_price?: string | number | null;
  evaluation_summary?: { pricing?: { upto?: number | string | null } } | null;
  final_price?: string | number | null;
  request_status: string;
  pickup_at?: string | null;
  created_at: string;
  updated_at?: string;
};

// What each staff status means for the customer. Unknown statuses are shown as they are.
const STATUS: Record<string, { label: string; note: string; tone: "neutral" | "wine" | "success" | "warning" | "danger" | "info" }> = {
  New: { label: "Submitted", note: "We have your request and will call you soon.", tone: "info" },
  Contacting: { label: "In touch", note: "Our team is trying to reach you about this phone.", tone: "info" },
  "Pickup booked": { label: "Pickup booked", note: "We'll come to collect your phone at the booked time.", tone: "wine" },
  Inspected: { label: "Phone checked", note: "We've checked your phone and are confirming the final price.", tone: "warning" },
  Closed: { label: "Closed", note: "This request is closed. You can start a new one any time.", tone: "neutral" },
  Contacted: { label: "In touch", note: "Our team has contacted you about this phone.", tone: "info" },
  Connected: { label: "In touch", note: "Our team has contacted you about this phone.", tone: "info" },
  Interested: { label: "Pickup being arranged", note: "We are arranging a time to collect your phone.", tone: "wine" },
  Reschedule: { label: "Rescheduled", note: "Your pickup has been moved to a new time.", tone: "warning" },
  RNR: { label: "We tried calling", note: "We couldn't reach you. We'll try again, or call us back.", tone: "warning" },
  Busy: { label: "We tried calling", note: "Your line was busy. We'll try again soon.", tone: "warning" },
  "Switch-Off": { label: "We tried calling", note: "Your phone was switched off. We'll try again soon.", tone: "warning" },
  "Switch Off": { label: "We tried calling", note: "Your phone was switched off. We'll try again soon.", tone: "warning" },
  "Price-Issue": { label: "Price under review", note: "We're checking the price with you.", tone: "warning" },
  "Device Issue": { label: "Phone check needed", note: "We found something to confirm about the phone.", tone: "warning" },
  Purchased: { label: "Sold", note: "Your phone has been collected and paid for.", tone: "success" },
  Converted: { label: "Sold", note: "Your phone has been collected and paid for.", tone: "success" },
  "Not Interested": { label: "Closed", note: "This request was closed.", tone: "neutral" },
  "Not-Interested": { label: "Closed", note: "This request was closed.", tone: "neutral" },
  Rejected: { label: "Not accepted", note: "We couldn't accept this phone.", tone: "danger" },
  Expired: { label: "Expired", note: "This request is no longer active. You can start a new one.", tone: "neutral" },
};

const dateText = (v: string) => new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export function AccountClient() {
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [requests, setRequests] = useState<SellRequest[] | null>(null);
  const [requestsError, setRequestsError] = useState("");

  const loadRequests = useCallback(async () => {
    setRequestsError("");
    try {
      const r = await fetch("/api/auth/my-sell-requests", { credentials: "include" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not load your sell requests.");
      setRequests(d.requests);
    } catch (e) {
      setRequestsError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then(async (r) => {
        if (r.status === 401) return router.replace("/login?next=/account");
        const d = await r.json();
        if (live && d.customer) setCustomer(d.customer);
      })
      .catch(() => router.replace("/login?next=/account"));
    const t = setTimeout(loadRequests, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [router, loadRequests]);

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => {});
    router.replace("/");
    router.refresh();
  };

  if (!customer) {
    return (
      <div className="grid gap-4" role="status" aria-label="Loading your account">
        <Skeleton className="h-28" />
        <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      {/* Greeting */}
      <section className="flex flex-wrap items-center gap-4 rounded-[1.5rem] bg-blush px-5 py-5 sm:px-7">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-wine-600 font-display text-xl font-bold text-white" aria-hidden>
          {customer.full_name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Hi, {customer.full_name.split(" ")[0]}</h1>
          <p className="text-sm text-muted">
            Customer ID <strong className="font-semibold text-ink">{customer.customer_id}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/sell" size="md">
            Sell another phone
          </LinkButton>
          <Button variant="secondary" size="md" onClick={signOut}>
            <LogOut className="size-4" aria-hidden /> Sign out
          </Button>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Requests requests={requests} error={requestsError} onRetry={loadRequests} />
        <div className="grid gap-5">
          <Details customer={customer} onChange={setCustomer} />
          <ChangePassword />
        </div>
      </div>
    </div>
  );
}

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Requests({ requests, error, onRetry }: { requests: SellRequest[] | null; error: string; onRetry: () => void }) {
  return (
    <Card title="My sell requests" action={requests && requests.length > 0 && <span className="text-sm text-muted">{requests.length} total</span>}>
      {error ? (
        <Alert tone="danger" className="flex flex-wrap items-center justify-between gap-3">
          {error}
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </Alert>
      ) : requests === null ? (
        <div className="grid gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-control border border-dashed border-line bg-canvas px-6 py-10 text-center">
          <Smartphone className="mx-auto size-8 text-wine-600" aria-hidden />
          <p className="mt-3 font-semibold text-ink">No sell requests yet</p>
          <p className="mt-1 text-sm text-muted">Check your phone&apos;s price and book a free pickup in a few minutes.</p>
          <LinkButton href="/sell" className="mt-4">
            Sell my phone
          </LinkButton>
        </div>
      ) : (
        <ul className="grid gap-3">
          {requests.map((r) => {
            const s = STATUS[r.request_status] ?? { label: r.request_status, note: "", tone: "neutral" as const };
            const d = r.device_details ?? {};
            const bestPrice = r.final_price ?? r.quoted_price;
            const uptoPrice = r.evaluation_summary?.pricing?.upto;
            return (
              <li key={r.request_id} className="rounded-control border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {[d.brand, d.model].filter(Boolean).join(" ") || "Phone"}
                      {d.storage && <span className="text-muted"> · {d.storage}</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {r.request_id} · Submitted {dateText(r.created_at)}
                    </p>
                  </div>
                  <Badge tone={s.tone}>{s.label}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
                  <p className="text-sm text-muted">
                    {r.request_status === "Pickup booked" && r.pickup_at ? (
                      <>
                        Pickup on{" "}
                        <strong className="text-ink">
                          {new Date(r.pickup_at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                        </strong>
                      </>
                    ) : (
                      s.note
                    )}
                  </p>
                  <div className="flex flex-wrap gap-5 text-right">
                    {uptoPrice !== null && uptoPrice !== undefined && <p><span className="block text-xs text-muted">Get up to</span><strong className="font-display text-lg text-ink">{formatINR(Number(uptoPrice))}</strong></p>}
                    {bestPrice !== null && bestPrice !== undefined && <p><span className="block text-xs text-muted">Your best price</span><strong className="font-display text-lg text-ink">{formatINR(Number(bestPrice))}</strong></p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function DetailRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wine-50 text-wine-600">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="truncate text-sm font-medium text-ink">{children}</dd>
      </div>
    </div>
  );
}

function Details({ customer, onChange }: { customer: Customer; onChange: (c: Customer) => void }) {
  const [editingCity, setEditingCity] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const saveCity = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const city = String(new FormData(e.currentTarget).get("city") || "").trim();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth/update-city", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not update your city.");
      onChange(d.customer);
      setEditingCity(false);
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="My details">
      <dl className="grid gap-3.5">
        <DetailRow icon={<Phone className="size-4" aria-hidden />} label="Mobile number">
          {customer.mobile_number}
        </DetailRow>
        <DetailRow icon={<Mail className="size-4" aria-hidden />} label="Gmail">
          {customer.email}
        </DetailRow>
        {editingCity ? (
          <form onSubmit={saveCity} className="grid gap-2">
            <Field id="account-city" label="City" error={error}>
              <Input id="account-city" name="city" defaultValue={customer.city ?? ""} minLength={2} maxLength={80} required autoFocus />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditingCity(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <DetailRow icon={<MapPin className="size-4" aria-hidden />} label="City">
              {customer.city || "Not added"}
            </DetailRow>
            <button
              type="button"
              onClick={() => setEditingCity(true)}
              aria-label="Change city"
              className="grid size-9 place-items-center rounded-full text-muted hover:bg-wine-50 hover:text-wine-600"
            >
              <Pencil className="size-4" aria-hidden />
            </button>
          </div>
        )}
        <DetailRow icon={<CalendarDays className="size-4" aria-hidden />} label="Member since">
          {dateText(customer.created_at)}
        </DetailRow>
      </dl>
      <p className="mt-4 text-xs text-muted">
        To change your name, mobile number or Gmail, contact our team.
      </p>
    </Card>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage(null);
    try {
      const r = await fetch("/api/auth/change-password", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not change your password.");
      form.reset();
      setOpen(false);
      setMessage({ tone: "success", text: "Your password has been changed." });
    } catch (x) {
      setMessage({ tone: "danger", text: (x as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Password"
      action={
        !open && (
          <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
            <KeyRound className="size-4" aria-hidden /> Change
          </Button>
        )
      }
    >
      {message && <Alert tone={message.tone} className={cn(open && "mb-4")}>{message.text}</Alert>}
      {open ? (
        <form onSubmit={submit} className="grid gap-3">
          <Field id="pw-current" label="Current password">
            <Input id="pw-current" name="currentPassword" type="password" autoComplete="current-password" required />
          </Field>
          <Field id="pw-new" label="New password" hint="8 to 72 characters.">
            <Input id="pw-new" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
          </Field>
          <Field id="pw-confirm" label="Confirm new password">
            <Input id="pw-confirm" name="confirmNewPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Saving…" : "Change password"}
            </Button>
          </div>
        </form>
      ) : (
        !message && <p className="text-sm text-muted">Keep your account safe with a password only you know.</p>
      )}
      <p className="sr-only">
        <Link href="/sell">Sell a phone</Link>
      </p>
    </Card>
  );
}
