"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Columns3, List } from "lucide-react";
import { useAdmin } from "../shell";
import { adminApi, dateTime, downloadCsv, statusColor, text, useAdminData, useDebounced, useStatuses } from "../lib";
import { PipelineBoard } from "../pipeline-board";
import { ContactButtons, STAGES, waitingFor, WaitingBadge } from "../sales";
import { Btn, BtnLink, DataTable, Empty, ErrorNote, Input, Loading, Panel, Select, StatusPill, StatusTile } from "../ui";

export type Device = { brand?: string; model?: string; storage?: string; area?: string; pincode?: string; city?: string };
export type Application = {
  id: number;
  request_id: string;
  full_name: string;
  mobile_number: string;
  email: string;
  city?: string;
  device_details?: Device;
  request_status: string;
  stage_reason?: string | null;
  pickup_at?: string | null;
  pickup_note?: string | null;
  assigned_to?: number | null;
  assigned_name?: string | null;
  last_staff_action?: string | null;
  next_followup?: string | null;
  created_at: string;
  quoted_price?: number | string | null;
  final_price?: number | string | null;
};

const deviceName = (d?: Device) => [d?.brand, d?.model, d?.storage].filter(Boolean).join(" ") || "—";

export function Orders() {
  const { refreshKey } = useAdmin();
  const { all: statuses } = useStatuses([refreshKey]);
  const router = useRouter();
  const pathname = usePathname() ?? "/admin/orders";
  const params = useSearchParams();
  const status = params?.get("status") ?? "";
  const openId = params?.get("open") ?? "";
  useEffect(() => {
    if (openId) router.replace(`/admin/orders/${openId}`);
  }, [openId, router]);
  const view = params?.get("view") === "board" ? "board" : "list";
  const [owner, setOwner] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("created_desc");
  // Date filter: days back from the moment it was chosen.
  const [range, setRange] = useState<{ days: string; at: number }>({ days: "", at: 0 });
  const q = useDebounced(search.trim());

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params?.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}${next.size ? "?" + next.toString() : ""}`, { scroll: false });
  };

  const list = useAdminData<{ applications: Application[] }>(
    `/applications?q=${encodeURIComponent(q)}&status=${encodeURIComponent(view === "board" ? "" : status)}&sort=${sort}&assigned=${owner}`,
    [refreshKey],
  );
  // Counts for the status cards always cover every order.
  const everything = useAdminData<{ applications: Application[] }>("/applications", [refreshKey]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    (everything.data?.applications ?? []).forEach((a) => (c[a.request_status] = (c[a.request_status] || 0) + 1));
    return c;
  }, [everything.data]);

  // Area, else PIN code, else city: the most precise place recorded on the request.
  const [place, setPlace] = useState("");
  const placeOf = (a: Application) => String(a.device_details?.area || a.device_details?.pincode || a.device_details?.city || a.city || "").trim();
  const places = useMemo(
    () => [...new Set((list.data?.applications ?? []).map(placeOf).filter(Boolean))].sort((x, y) => x.localeCompare(y)),
    [list.data],
  );
  const rows = useMemo(() => {
    const days = Number(range.days);
    return (list.data?.applications ?? []).filter(
      (a) => (!days || range.at - new Date(a.created_at).getTime() <= days * 864e5) && (!place || placeOf(a) === place),
    );
  }, [list.data, range, place]);

  // A customer ID with no orders gets a pointer to their profile instead.
  const [noSale, setNoSale] = useState<{ q: string; customer: { id: number; full_name: string; customer_id: string } } | null>(null);
  const searchFoundNothing = Boolean(q && list.data && !list.data.applications.length);
  const noSaleCustomer = searchFoundNothing && noSale?.q === q ? noSale.customer : null;
  useEffect(() => {
    if (!searchFoundNothing) return;
    adminApi<{ customers: { id: number; full_name: string; customer_id: string; application_count: number }[] }>(
      `/customers?q=${encodeURIComponent(q)}&sort=created_desc`,
    )
      .then((d) => {
        const match = d.customers.find((x) => String(x.customer_id).toLowerCase() === q.toLowerCase());
        if (match && Number(match.application_count) === 0) setNoSale({ q, customer: match });
      })
      .catch(() => {});
  }, [q, searchFoundNothing]);

  const exportCsv = () =>
    downloadCsv(
      "sell-orders.csv",
      ["ID", "Date", "Customer", "Email", "Phone", "Device", "Status"],
      rows.map((a) => [a.request_id, a.created_at, a.full_name, a.email, a.mobile_number, [a.device_details?.brand, a.device_details?.model].join(" "), a.request_status]),
    );

  return (
    <>
      {view === "list" && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatusTile label="All" count={everything.data?.applications.length ?? "…"} color="#171316" active={!status} onClick={() => setParam("status", "")} />
          {statuses.map((s, i) => (
            <StatusTile key={s.id} label={s.name} count={counts[s.name] || 0} color={statusColor(i)} active={status === s.name} onClick={() => setParam("status", s.name)} />
          ))}
        </div>
      )}

      <Panel
        eyebrow="Order control centre"
        title={view === "board" ? "Orders board" : status ? `${status} orders` : "All orders"}
        description={view === "board" ? "Drag an order to another stage. Click a card to open it." : "Search any request or customer ID, then open the complete application."}
        actions={
          <>
            <div className="inline-flex rounded-control border border-line bg-canvas p-0.5" role="group" aria-label="Orders view">
              {(["list", "board"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setParam("view", v === "board" ? "board" : "")}
                  aria-pressed={view === v}
                  className={
                    view === v
                      ? "inline-flex items-center gap-1.5 rounded-[0.6rem] bg-surface px-3 py-1.5 text-sm font-semibold text-ink shadow-card"
                      : "inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-muted hover:text-ink"
                  }
                >
                  {v === "board" ? <Columns3 className="size-4" aria-hidden /> : <List className="size-4" aria-hidden />}
                  {v === "board" ? "Board" : "List"}
                </button>
              ))}
            </div>
            <Btn onClick={exportCsv}>Export</Btn>
          </>
        }
      >
        <div className="mb-4 grid gap-2 md:grid-cols-3 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr]">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search request ID, customer ID, name, phone, Gmail or model" aria-label="Search orders" />
          <Select value={view === "board" ? "" : status} disabled={view === "board"} onChange={(e) => setParam("status", e.target.value)} aria-label="Stage">
            <option value="">All stages</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.name}>{s.name}</option>
            ))}
          </Select>
          <Select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner">
            <option value="">Everyone&apos;s orders</option>
            <option value="me">My orders</option>
            <option value="none">Unassigned</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="created_desc">Newest first</option>
            <option value="created_asc">Oldest first</option>
            <option value="customer_asc">Customer name</option>
            <option value="status_asc">Stage</option>
            <option value="price_desc">Highest quoted price</option>
          </Select>
          <Select value={range.days} onChange={(e) => setRange({ days: e.target.value, at: Date.now() })} aria-label="Date filter">
            <option value="">All time</option>
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </Select>
          <Select value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Area">
            <option value="">All areas</option>
            {places.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </div>
        {list.error ? (
          <ErrorNote message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : noSaleCustomer ? (
          <Empty action={<BtnLink href={`/admin/users?open=${noSaleCustomer.id}`}>View customer profile</BtnLink>}>
            <strong className="block text-ink">No sell from this customer</strong>
            {noSaleCustomer.full_name} · {noSaleCustomer.customer_id} has no sell application.
          </Empty>
        ) : view === "board" ? (
          <PipelineBoard
            cards={rows}
            onOpen={(id) => router.push(`/admin/orders/${id}`)}
            onChanged={() => {
              list.reload();
              everything.reload();
            }}
          />
        ) : (
          <DataTable headers={["Request ID", "Customer", "Device", "Area", "Stage", "Owner", "Submitted", "Contact", ""]} empty="No orders found for this search.">
            {rows.map((x) => (
              <tr key={x.id}>
                <td>{x.request_id}</td>
                <td>
                  {x.full_name}
                  <small className="block text-xs text-muted">{x.mobile_number}</small>
                </td>
                <td>{deviceName(x.device_details)}</td>
                <td>{text(x.device_details?.area || x.device_details?.pincode || x.city)}</td>
                <td>
                  <div className="flex flex-wrap items-center gap-1">
                    <StatusPill>{x.request_status}</StatusPill>
                    <WaitingBadge label={waitingFor(x)} />
                  </div>
                  {x.stage_reason && <small className="block text-xs text-muted">{x.stage_reason}</small>}
                  {x.request_status === "Pickup booked" && x.pickup_at && (
                    <small className="flex items-center gap-1 text-xs font-semibold text-wine-600">
                      <CalendarClock className="size-3" aria-hidden /> {dateTime(x.pickup_at)}
                    </small>
                  )}
                </td>
                <td>{text(x.assigned_name)}</td>
                <td>{dateTime(x.created_at)}</td>
                <td>
                  <ContactButtons compact mobile={x.mobile_number} name={x.full_name} requestId={x.request_id} device={deviceName(x.device_details)} />
                </td>
                <td>
                  <Btn onClick={() => router.push(`/admin/orders/${x.id}`)}>View application</Btn>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>

    </>
  );
}
