"use client";

import { ArrowLeft, CalendarDays, Eye, IndianRupee, Mail, Phone, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useAdmin } from "../shell";
import { dateTime, money, patch, post, useAdminData } from "../lib";
import { ContactButtons } from "../sales";
import { Btn, ErrorNote, Loading } from "../ui";
import { Card, Row } from "./order-detail";

type Lead = {
  id: string;
  brand: string;
  model: string;
  storage: string;
  amount: number | string | null;
  views: number | null;
  status: string;
  created_at: string;
  report?: { report?: [string, string, string][] } | null;
  converted_request_id?: number | null;
  converted_request?: string | null;
  customer_pk: number;
  customer_id: string;
  full_name: string;
  mobile_number: string;
  email: string;
  city?: string | null;
  customer_since?: string;
};

// What each lead status means, so staff pick the right one.
const STATUS_HELP: Record<string, string> = {
  New: "Not contacted yet.",
  Contacting: "Trying to reach the customer.",
  Interested: "Wants to sell. Convert to an order to book the pickup.",
  "Not interested": "Decided not to sell for now.",
};

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-control bg-canvas px-4 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-wine-600 shadow-card">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="truncate font-display text-lg font-bold text-ink">{children}</p>
      </div>
    </div>
  );
}

export function LeadDetail({ id }: { id: string }) {
  const router = useRouter();
  const { notify } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ lead: Lead; statuses: string[] }>(`/leads/${id}`, []);
  const [busy, setBusy] = useState(false);
  const lead = data?.lead;

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading || !lead) return <Loading label="Loading lead…" />;

  const device = [lead.brand, lead.model].filter(Boolean).join(" ");
  const converted = Boolean(lead.converted_request_id);
  const choices = (data?.statuses ?? []).filter((s) => s !== "Converted");

  const setStatus = async (next: string) => {
    if (next === lead.status) return;
    setBusy(true);
    try {
      await patch(`/applications/${lead.id}/status`, { status: next });
      notify(`Lead marked ${next}.`);
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const convert = async () => {
    if (!confirm(`Create an order for ${lead.full_name}'s ${device} ${lead.storage}? It starts in New and is assigned to you.`)) return;
    setBusy(true);
    try {
      const d = (await post(`/leads/${lead.id}/convert`)) as { request?: { id: number; request_id: string } };
      notify(`Order ${d.request?.request_id ?? ""} created.`);
      if (d.request?.id) router.push(`/admin/orders/${d.request.id}`);
      else reload();
    } catch (e) {
      notify((e as Error).message, true);
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div>
        <Link href="/admin/crm" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-wine-600">
          <ArrowLeft className="size-4" aria-hidden /> Back to leads
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-wine-600">Lead · {lead.status}</p>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{lead.full_name}</h1>
            <p className="mt-1 text-sm text-muted">
              Checked the price of {device} {lead.storage}
            </p>
          </div>
          {converted ? (
            <Link
              href={`/admin/orders/${lead.converted_request_id}`}
              className="inline-flex min-h-10 items-center rounded-control bg-success px-4 text-sm font-semibold text-white hover:opacity-90"
            >
              Open order {lead.converted_request}
            </Link>
          ) : (
            <Btn tone="primary" disabled={busy} onClick={convert}>
              Convert to order
            </Btn>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Fact icon={<CalendarDays className="size-4" aria-hidden />} label="Date">
          {dateTime(lead.created_at).split(",")[0]}
        </Fact>
        <Fact icon={<Smartphone className="size-4" aria-hidden />} label="Phone model">
          {device} {lead.storage}
        </Fact>
        <Fact icon={<IndianRupee className="size-4" aria-hidden />} label="Price shown">
          {lead.amount === null || lead.amount === undefined ? "Not set" : money(lead.amount)}
        </Fact>
        <Fact icon={<Eye className="size-4" aria-hidden />} label="Views">
          {lead.views ?? 0} {Number(lead.views) === 1 ? "time" : "times"}
        </Fact>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          <Card title="Status">
            {converted ? (
              <p className="text-sm text-muted">
                This lead became order{" "}
                <Link href={`/admin/orders/${lead.converted_request_id}`} className="font-semibold text-wine-600 hover:underline">
                  {lead.converted_request}
                </Link>
                . Track it from there.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {choices.map((st) => {
                  const current = st === lead.status;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={busy}
                      aria-pressed={current}
                      onClick={() => setStatus(st)}
                      className={cn(
                        "rounded-control border p-3 text-left transition-colors",
                        current ? "border-wine-600 bg-wine-50" : "border-line hover:border-wine-300 hover:bg-wine-50",
                      )}
                    >
                      <span className={cn("block text-sm font-semibold", current ? "text-wine-700" : "text-ink")}>{st}</span>
                      <span className="block text-xs text-muted">{STATUS_HELP[st]}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {lead.report?.report?.length ? (
            <Card title="Answers they gave">
              <dl>
                {lead.report.report.map((r, i) => (
                  <Row key={i} label={`${r[0]}: ${r[1]}`}>
                    {r[2]}
                  </Row>
                ))}
              </dl>
            </Card>
          ) : null}
        </div>

        <div className="grid gap-5">
          <Card title="Contact">
            <div className="grid gap-2 text-sm">
              <a href={`tel:${lead.mobile_number}`} className="flex items-center gap-2 text-ink hover:text-wine-600">
                <Phone className="size-4 text-wine-600" aria-hidden /> {lead.mobile_number}
              </a>
              <a href={`mailto:${lead.email}`} className="flex items-center gap-2 break-all text-ink hover:text-wine-600">
                <Mail className="size-4 shrink-0 text-wine-600" aria-hidden /> {lead.email}
              </a>
            </div>
            <div className="mt-4">
              <ContactButtons mobile={lead.mobile_number} name={lead.full_name} device={`${device} ${lead.storage}`} />
            </div>
          </Card>

          <Card
            title="Customer"
            action={
              <Link href={`/admin/users?open=${lead.customer_pk}`} className="text-xs font-semibold text-wine-600 hover:underline">
                Profile
              </Link>
            }
          >
            <dl>
              <Row label="Name">{lead.full_name}</Row>
              <Row label="Customer ID">{lead.customer_id}</Row>
              <Row label="City">{lead.city}</Row>
              <Row label="Joined">{lead.customer_since ? dateTime(lead.customer_since).split(",")[0] : "—"}</Row>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
