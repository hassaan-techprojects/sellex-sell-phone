"use client";

import { useState } from "react";
import Link from "next/link";
import { StaffAvatar } from "../header-tools";
import { ContactButtons } from "../sales";
import { useAdmin } from "../shell";
import { dateTime, money, statusColor, text, useAdminData } from "../lib";
import { BtnLink, DataTable, ErrorNote, Loading, Panel, Select, StatCard, StatusPill, StatusTile } from "../ui";

type Overview = {
  totals: Record<string, number | string | null>;
  statuses: { name: string; count: number }[];
  recent: { id: number; request_id: string; full_name: string; mobile_number: string; device_details?: { model?: string }; request_status: string; created_at: string }[];
  pickups?: { id: number; request_id: string; pickup_at: string; pickup_note?: string | null; full_name: string; mobile_number: string; assigned_name?: string | null; device_details?: { brand?: string; model?: string; area?: string } }[];
};

export function Dashboard() {
  const { refreshKey, staff } = useAdmin();
  const [period, setPeriod] = useState("30d");
  const { active } = useStatuses([refreshKey]);
  const { data, error, loading, reload } = useAdminData<Overview>(`/overview?period=${period}`, [refreshKey]);
  const t = data?.totals ?? {};

  const stats: [string, string, string, string][] = [
    ["Total sell orders", text(t.applications), "All non-archived applications", "/admin/orders"],
    ["New orders", text(t.new_applications), "Waiting for the first contact", "/admin/orders?status=New"],
    ["Today's applications", text(t.today_applications), "New requests received today", "/admin/orders"],
    ["Pending follow-ups", text(t.pending_followups), "Scheduled customer calls", "/admin/follow-ups"],
    ["Overdue follow-ups", text(t.overdue_followups), "Follow-ups that need attention", "/admin/follow-ups?filter=overdue"],
    ["Interested customers", text(t.interested), "Potential phone purchases", "/admin/orders?status=Interested"],
    ["Purchased phones", text(t.purchased), "Completed purchase requests", "/admin/purchases"],
    ["Total customers", text(t.customers), "Registered accounts", "/admin/users"],
    ["Total purchase value", money(t.purchase_spend), "Actual recorded buying spend", "/admin/finance"],
    ["Average purchase price", money(t.average_purchase_price), "Per recorded purchase", "/admin/finance"],
    ["Conversion rate", Number(t.conversion_rate || 0).toFixed(1) + "%", "Purchased / active applications", "/admin/reports"],
  ];
  // The status API includes disabled legacy statuses too, so historical orders remain discoverable.\n  const tiles = data?.statuses ?? [];

  if (error) return <ErrorNote message={error} onRetry={reload} />;

  return (
    <>
      {/* Greeting, with today's two most useful numbers. */}
      <section className="flex flex-wrap items-center gap-4 rounded-card bg-blush px-5 py-4 sm:px-6">
        <StaffAvatar staff={staff} className="size-12 text-lg" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">Welcome back, {staff.full_name}</h2>
          <p className="text-sm text-muted">
            {loading && !data
              ? "Loading today's summary…"
              : `${text(t.today_applications)} new ${Number(t.today_applications) === 1 ? "request" : "requests"} today · ${text(t.pending_followups)} ${Number(t.pending_followups) === 1 ? "follow-up" : "follow-ups"} pending`}
          </p>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([label, value, hint, href]) => (
          <StatCard key={label} label={label} value={loading && !data ? "…" : value} hint={hint} href={href} />
        ))}
      </div>

      <Panel
        eyebrow="Application pipeline"
        title="Requests by status"
        description="Select a period to review lead movement. Choose a status tile to open matching orders."
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              Period
              <Select value={period} onChange={(e) => setPeriod(e.target.value)} className="w-40">
                <option value="30d">Last 30 days</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="all">All time</option>
              </Select>
            </label>
            <BtnLink href="/admin/orders?view=board">Open board</BtnLink>
          </>
        }
      >
        {loading && !data ? (
          <Loading />
        ) : (
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((x, i) => (
              <StatusTile key={x.name} label={x.name} count={Number(x.count || 0)} color={statusColor(i)} href={`/admin/orders?status=${encodeURIComponent(x.name)}`} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Today's pickups" description="Pickups booked for today, and any earlier ones still waiting." actions={<BtnLink href="/admin/orders?view=board">Open board</BtnLink>}>
        {loading && !data ? (
          <Loading />
        ) : !data?.pickups?.length ? (
          <p className="rounded-control border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No pickups booked for today.</p>
        ) : (
          <ul className="grid gap-2">
            {data.pickups.map((p) => {
              const late = new Date(p.pickup_at) < new Date(new Date().setHours(0, 0, 0, 0));
              const device = [p.device_details?.brand, p.device_details?.model].filter(Boolean).join(" ");
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/orders/${p.id}`} className="font-semibold text-ink hover:text-wine-600">
                      {new Date(p.pickup_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · {device || "Phone"}
                    </Link>
                    <p className="truncate text-xs text-muted">
                      {late && <span className="mr-1 font-semibold text-danger">Missed {dateTime(p.pickup_at).split(",")[0]} ·</span>}
                      {p.full_name} · {p.request_id}
                      {p.device_details?.area ? ` · ${p.device_details.area}` : ""}
                      {p.assigned_name ? ` · ${p.assigned_name}` : ""}
                      {p.pickup_note ? ` · ${p.pickup_note}` : ""}
                    </p>
                  </div>
                  <ContactButtons compact mobile={p.mobile_number} name={p.full_name} requestId={p.request_id} device={device} />
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel eyebrow="Recent activity" title="Latest sell applications" actions={<BtnLink href="/admin/orders">All activity</BtnLink>}>
        {loading && !data ? (
          <Loading />
        ) : (
          <DataTable headers={["Request ID", "Customer", "Phone", "Device", "Status", "Submitted", ""]}>
            {(data?.recent ?? []).map((x) => (
              <tr key={x.id}>
                <td>{x.request_id}</td>
                <td>{x.full_name}</td>
                <td>{x.mobile_number}</td>
                <td>{text(x.device_details?.model)}</td>
                <td>
                  <StatusPill>{x.request_status}</StatusPill>
                </td>
                <td>{dateTime(x.created_at)}</td>
                <td>
                  <BtnLink href={`/admin/orders/${x.id}`}>View application</BtnLink>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
