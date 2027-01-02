"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { useAdmin } from "../shell";
import { dateOnly, downloadCsv, money, statusColor, useAdminData } from "../lib";
import { Btn, DataTable, ErrorNote, Input, Loading, Panel, Select, StatusPill, StatusTile } from "../ui";

type Lead = {
  id: string;
  created_at: string;
  status: string;
  amount: number | string | null;
  customer: string;
  email: string;
  phone: string;
  category: string;
  product: string;
  views: number | null;
  converted_request_id?: number | null;
  converted_request?: string | null;
  record_type?: "lead" | "application";
};

function inDateRange(created: string, mode: string, from: string, to: string) {
  if (mode === "all") return true;
  const dt = new Date(created);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (mode === "today") return dt >= start;
  if (mode === "yesterday") {
    const y = new Date(start);
    y.setDate(y.getDate() - 1);
    return dt >= y && dt < start;
  }
  if (mode === "7" || mode === "30") {
    const f = new Date(now);
    f.setDate(f.getDate() - Number(mode));
    return dt >= f;
  }
  if (mode === "custom") return (!from || dt >= new Date(from + "T00:00:00")) && (!to || dt <= new Date(to + "T23:59:59.999"));
  return true;
}

// Leads: signed-in customers who checked a price but have not submitted that phone.
// Staff call them, track the outcome, and convert the interested ones into orders.
export function Crm() {
  const { refreshKey } = useAdmin();
  const router = useRouter();
  const { data, error, loading, reload } = useAdminData<{ visitors: Lead[]; statusCounts?: { status: string; count: number }[] }>("/sell-visitors", [refreshKey]);
  const visitorAnalytics = useAdminData<{ summary: { events: number; sessions: number; today_events: number; today_sessions: number }; pages: { page_path: string; views: number }[] }>("/visitors", [refreshKey]);
  const [mode, setMode] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [size, setSize] = useState(10);

  const rows = useMemo(() => data?.visitors ?? [], [data]);
  const dated = useMemo(() => rows.filter((r) => inDateRange(r.created_at, mode, from, to)), [rows, mode, from, to]);
  const categories = useMemo(() => [...new Set(rows.map((r) => r.category).filter(Boolean))].sort(), [rows]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: dated.length };
    dated.forEach((r) => (c[r.status] = (c[r.status] || 0) + 1));
    return c;
  }, [dated]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dated.filter(
      (r) =>
        (status === "all" || r.status === status) &&
        (category === "all" || String(r.category || "").toLowerCase() === category.toLowerCase()) &&
        [r.customer, r.email, r.phone, r.product].join(" ").toLowerCase().includes(q),
    );
  }, [dated, search, status, category]);

  // The page number belongs to one set of filters; changing a filter starts at page 1.
  const filterKey = JSON.stringify([search, status, category, mode, from, to, size]);
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setPage = (p: number) => setPaging({ key: filterKey, page: p });
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages);
  const start = (current - 1) * size;
  const shown = filtered.slice(start, start + size);

  const exportCsv = () =>
    downloadCsv(
      "sellex-leads.csv",
      ["Date", "Customer", "Email", "Phone", "Product", "Price shown", "Views", "Status", "Order"],
      filtered.map((r) => [dateOnly(r.created_at), r.customer, r.email, r.phone, r.product, r.amount ?? "", r.views ?? "", r.status, r.converted_request ?? ""]),
    );

  return (
    <>
      <Panel eyebrow="CUSTOMER RELATIONSHIP MANAGEMENT" title="CRM · Sell Visitors" description="Manage price-check visitors and submitted sell applications, track their status and open complete records." actions={<><Link href="/admin/orders" className="inline-flex min-h-9 items-center rounded-control border border-line px-3.5 text-sm font-semibold text-ink hover:bg-wine-50">Sell Orders</Link><Btn onClick={() => { reload(); visitorAnalytics.reload(); }}>↻ Refresh</Btn></>}>
        <p className="text-sm text-muted">Choose a status below to filter the visitor and application list.</p>
      </Panel>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {["all", ...(data?.statusCounts ?? []).map((x) => x.status)].map((key, i) => (
          <StatusTile
            key={key}
            label={key === "all" ? "All" : key}
            count={loading && !data ? "…" : counts[key] || 0}
            color={key === "all" ? "#171316" : statusColor(i - 1)}
            active={status === key}
            onClick={() => setStatus(key)}
          />
        ))}
      </div>

      <Panel eyebrow="Website traffic" title="Visitor activity" description="Anonymous website activity only. These counts are not matched to named customers.">
        {visitorAnalytics.error ? (
          <ErrorNote message={visitorAnalytics.error} onRetry={visitorAnalytics.reload} />
        ) : visitorAnalytics.loading && !visitorAnalytics.data ? (
          <Loading />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["Total events", visitorAnalytics.data?.summary.events ?? 0],
                ["Unique sessions", visitorAnalytics.data?.summary.sessions ?? 0],
                ["Events today", visitorAnalytics.data?.summary.today_events ?? 0],
                ["Sessions today", visitorAnalytics.data?.summary.today_sessions ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-control border border-line bg-surface px-4 py-3">
                  <p className="text-xs text-muted">{label}</p>
                  <p className="mt-1 text-xl font-semibold text-ink">{Number(value).toLocaleString("en-IN")}</p>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <p className="mb-2 text-sm font-semibold text-ink">Most viewed pages</p>
              {visitorAnalytics.data?.pages.length ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {visitorAnalytics.data.pages.slice(0, 8).map((page) => (
                    <div key={page.page_path || "unknown"} className="flex items-center justify-between gap-3 rounded-control border border-line px-3 py-2 text-sm">
                      <span className="min-w-0 truncate text-muted">{page.page_path || "Unknown page"}</span>
                      <span className="shrink-0 font-semibold text-ink">{Number(page.views).toLocaleString("en-IN")}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">No visitor events have been recorded yet.</p>
              )}
            </div>
          </>
        )}
      </Panel>

      <Panel
        title="Leads"
        description="Customers who checked a price but haven't submitted that phone yet. Call them, record the outcome, and convert interested ones into orders."
        actions={
          <>
            <Select value={mode} onChange={(e) => setMode(e.target.value)} className="w-40" aria-label="Date filter">
              <option value="all">All time</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="custom">Custom range</option>
            </Select>
            {mode === "custom" && (
              <>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" className="w-40" />
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" className="w-40" />
              </>
            )}
            <Btn onClick={exportCsv}>Export</Btn>
          </>
        }
      >
        <div className="mb-4 grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto]">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, Gmail or model" aria-label="Search leads" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
            <option value="all">All statuses</option>
            {(data?.statusCounts ?? []).map((st) => (
              <option key={st.status} value={st.status}>{st.status}</option>
            ))}
          </Select>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Brand filter">
            <option value="all">All brands</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-sm whitespace-nowrap">
            Show
            <Select value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-20">
              {[10, 25, 50, 100].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
            entries
          </label>
        </div>

        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : (
          <DataTable headers={["Date", "Customer", "Phone model", "Price shown", "Views", "Status", ""]} empty="No leads match these filters.">
            {shown.map((r) => (
              <tr
                key={r.id}
                tabIndex={0}
                onClick={() => router.push(r.record_type === "application" ? "/admin/orders/" + r.id : "/admin/crm/" + r.id)}
                onKeyDown={(e) => e.key === "Enter" && router.push(r.record_type === "application" ? "/admin/orders/" + r.id : "/admin/crm/" + r.id)}
                className="cursor-pointer hover:bg-wine-50 focus-visible:bg-wine-50 focus-visible:outline-none"
                aria-label={`Open ${r.record_type === "application" ? "application" : "visitor"}: ${r.customer}, ${r.product}`}
              >
                <td>{dateOnly(r.created_at)}</td>
                <td>
                  <strong className="block text-ink">{r.customer || "—"}</strong>
                  <small className="block text-xs text-muted">{r.email}</small><small className="block text-xs text-muted">{r.phone}</small>
                </td>
                <td>{r.product || "—"}<small className="block text-xs text-muted">{r.record_type === "application" ? "Submitted application" : "Price viewed"}</small></td>
                <td className="font-semibold">{r.amount === null || r.amount === undefined ? "—" : money(r.amount)}</td>
                <td>{r.views ?? "—"}</td>
                <td>
                  <StatusPill>{r.status}</StatusPill>
                </td>
                <td className="text-right text-sm font-semibold text-wine-600">{r.record_type === "application" ? "View application →" : "View visitor →"}</td>
              </tr>
            ))}
          </DataTable>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <span>{filtered.length ? `Showing ${start + 1}–${Math.min(start + size, filtered.length)} of ${filtered.length} leads` : "Showing 0 leads"}</span>
          <div className="flex items-center gap-2">
            <Btn disabled={current <= 1} onClick={() => setPage(current - 1)}>
              Previous
            </Btn>
            <span>
              Page {current} of {pages}
            </span>
            <Btn disabled={current >= pages} onClick={() => setPage(current + 1)}>
              Next
            </Btn>
          </div>
        </div>
      </Panel>

      <Incomplete />
    </>
  );
}

type IncompleteRow = { full_name: string; email: string; mobile_number: string; brand?: string; model?: string; storage?: string; amount?: number | null; best?: number | null; report?: [string, string, string][] };

function Incomplete() {
  const { refreshKey } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ rows: IncompleteRow[] }>("/incomplete", [refreshKey]);
  const rows = data?.rows ?? [];
  return (
    <Panel
      eyebrow="Not finished"
      title={`Incomplete applications${data ? ` (${rows.length})` : ""}`}
      description="Customers who signed in or checked a price but did not submit a sell request."
    >
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : rows.length ? (
        <div className="grid gap-2">
          {rows.map((r, i) => (
            <details key={i} className="rounded-control border border-line px-3 py-2 text-sm open:bg-canvas">
              <summary className="cursor-pointer">
                <strong className="text-ink">{r.full_name}</strong> · {r.mobile_number} · {r.email} · {r.model ? `${r.brand} ${r.model} ${r.storage}` : "Signed in only"}
              </summary>
              <div className={cn("mt-2 grid gap-1 text-muted")}>
                {r.amount ? (
                  <p>
                    Get upto: <strong className="text-ink">₹{r.amount}</strong>
                    {r.best !== null && r.best !== undefined && (
                      <>
                        {" "}· Best price: <strong className="text-ink">₹{r.best}</strong>
                      </>
                    )}
                  </p>
                ) : null}
                {r.report?.length ? (
                  r.report.map((x, j) => (
                    <p key={j}>
                      {x[1]}: <strong className="text-ink">{x[2]}</strong>
                    </p>
                  ))
                ) : (
                  <p>No answers yet.</p>
                )}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">No incomplete applications.</p>
      )}
    </Panel>
  );
}
