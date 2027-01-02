"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAdmin } from "../shell";
import { dateTime, money, patch, put, text, useAdminData, useDebounced, useStatuses } from "../lib";
import type { Application } from "./orders";
import { Btn, BtnLink, DataTable, Detail, DetailGrid, ErrorNote, Input, Loading, Panel, Select } from "../ui";

type Customer = { id: number; customer_id: string; full_name: string; mobile_number: string; email: string; city?: string; application_count: number; created_at: string; updated_at?: string; phone_verified?: boolean };

export function UsersPage() {
  const { refreshKey } = useAdmin();
  const router = useRouter();
  const pathname = usePathname() ?? "/admin/users";
  const params = useSearchParams();
  const openId = params?.get("open") ?? "";
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("created_desc");
  const q = useDebounced(search.trim());
  const { data, error, loading, reload } = useAdminData<{ customers: Customer[] }>(`/customers?q=${encodeURIComponent(q)}&sort=${sort}`, [refreshKey]);
  const open = (id: string) => router.replace(id ? `${pathname}?open=${id}` : pathname, { scroll: false });

  return (
    <>
      <Panel eyebrow="Customer directory" title="Users and customer profiles" description="Everyone who has created a customer account on the website.">
        <div className="mb-4 grid gap-2 md:grid-cols-[2fr_1fr]">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer ID, name, phone or Gmail" aria-label="Search customers" />
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="created_desc">Newest first</option>
            <option value="created_asc">Oldest first</option>
            <option value="name_asc">Name</option>
            <option value="applications_desc">Most applications</option>
          </Select>
        </div>
        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : (
          <DataTable headers={["Customer ID", "Customer name", "Phone", "Gmail", "City", "Sell applications", "Joined", ""]}>
            {(data?.customers ?? []).map((c) => (
              <tr key={c.id} className={String(c.id) === openId ? "bg-wine-50" : undefined}>
                <td>{c.customer_id}</td>
                <td>{c.full_name}</td>
                <td>{c.mobile_number}</td>
                <td>{c.email}</td>
                <td>{text(c.city)}</td>
                <td>{c.application_count}</td>
                <td>{dateTime(c.created_at)}</td>
                <td>
                  <Btn onClick={() => open(String(c.id))}>View profile</Btn>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>
      {openId && <CustomerProfile id={openId} onClose={() => open("")} />}
    </>
  );
}

function CustomerProfile({ id, onClose }: { id: string; onClose: () => void }) {
  const { refreshKey } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ customer: Customer; applications: (Application & { get_upto?: number | null })[] }>(`/customers/${id}`, [refreshKey]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), [id]);
  const c = data?.customer;
  return (
    <div ref={ref} className="scroll-mt-20">
      <Panel eyebrow="Customer profile" title={c?.full_name ?? "Customer"} actions={<Btn onClick={onClose}>Close ×</Btn>}>
        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : loading || !c ? (
          <Loading />
        ) : (
          <div className="grid gap-5">
            <DetailGrid>
              <Detail label="Customer ID" value={c.customer_id} />
              <Detail label="Full name" value={c.full_name} />
              <Detail label="Mobile" value={c.mobile_number} />
              <Detail label="Gmail" value={c.email} />
              <Detail label="City" value={c.city} />
              <Detail label="Phone verified" value={c.phone_verified ? "Yes" : "No"} />
              <Detail label="Joined" value={dateTime(c.created_at)} />
              <Detail label="Updated" value={dateTime(c.updated_at)} />
            </DetailGrid>
            <section>
              <h3 className="mb-2 font-semibold text-ink">Sell request history</h3>
              <DataTable headers={["Request", "Device", "Status", "Submitted", "Quoted price", ""]} empty="No sell requests from this customer.">
                {(data?.applications ?? []).map((a) => (
                  <tr key={a.id}>
                    <td>{a.request_id}</td>
                    <td>{[a.device_details?.brand, a.device_details?.model, a.device_details?.storage].filter(Boolean).join(" ")}</td>
                    <td>{a.request_status}</td>
                    <td>{dateTime(a.created_at)}</td>
                    <td>
                      {money(a.quoted_price)}
                      {a.get_upto ? <small className="block text-xs text-muted">Get upto {money(a.get_upto)}</small> : null}
                    </td>
                    <td>
                      <BtnLink href={`/admin/orders/${a.id}`}>View application</BtnLink>
                    </td>
                  </tr>
                ))}
              </DataTable>
            </section>
          </div>
        )}
      </Panel>
    </div>
  );
}

// City Management: every application by city and area, linked to its full details.
export function Statuses() {
  const { refreshKey, notify } = useAdmin();
  const { all, reload } = useStatuses([refreshKey]);
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState("");

  const save = async (id: number, body: object, done: string) => {
    try {
      await patch(`/statuses/${id}`, body);
      notify(done);
      setEditing(null);
      reload();
    } catch (x) {
      notify((x as Error).message, true);
    }
  };

  return (
    <Panel
      eyebrow="Visibility control"
      title="Disable / Enable"
      description="Deactivating a status hides it from the active workflow. Existing applications and history remain saved."
    >
      <ul className="grid gap-2">
        {all.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line px-4 py-3">
            {editing === s.id ? (
              <form
                className="flex flex-1 flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name.trim()) save(s.id, { name: name.trim(), is_active: s.is_active }, "Status renamed.");
                }}
              >
                <Input value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" aria-label="New status name" autoFocus />
                <Btn type="submit" tone="primary">
                  Save name
                </Btn>
                <Btn onClick={() => setEditing(null)}>Cancel</Btn>
              </form>
            ) : (
              <strong className="min-w-40 flex-1 text-ink">{s.name}</strong>
            )}
            <span className={s.is_active ? "text-sm text-success" : "text-sm text-muted"}>{s.is_active ? "Active" : "Disabled"}</span>
            <span className="text-sm text-muted">{s.is_system ? "Protected" : "Custom status"}</span>
            {!s.is_system && editing !== s.id && (
              <>
                <Btn
                  onClick={() => {
                    setEditing(s.id);
                    setName(s.name);
                  }}
                >
                  Rename
                </Btn>
                <Btn onClick={() => save(s.id, { is_active: !s.is_active }, "Status visibility updated. Existing data is retained.")}>{s.is_active ? "Disable" : "Enable"}</Btn>
              </>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const PERMISSIONS: [string, string][] = [
  ["catalogue_view", "View phone catalogue"], ["catalogue_manage", "Add/edit models and storage"], ["catalogue_pricing", "Change Get Upto prices"],
  ["followups_view", "View follow-ups"], ["followups_manage", "Schedule/complete follow-ups"], ["purchases_view", "View purchases"],
  ["purchases_manage", "Record purchases"], ["inventory_view", "View inventory"], ["inventory_manage", "Edit inventory"],
  ["finance_view", "View finance"], ["finance_manage", "Record expenses"], ["partners_view", "View partners"],
  ["partners_manage", "Manage partners"], ["visitors_view", "View visitors"], ["reports_view", "View reports"], ["audit_view", "View activity logs"],
];

type PermUser = { id: number; full_name: string; email: string; role: string; is_active: boolean };
type PermRow = { admin_user_id: number; permission_key: string; is_allowed: boolean };

export function Permissions() {
  const { refreshKey } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ users: PermUser[]; permissions: PermRow[] }>("/permissions", [refreshKey]);
  return (
    <Panel eyebrow="Staff access control" title="Permissions" description="Admin accounts always keep full control. Give analysts only the sections and actions they need.">
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (
        <div className="grid gap-4">
          {(data?.users ?? []).map((u) => (
            <PermissionCard key={u.id} user={u} rows={(data?.permissions ?? []).filter((p) => String(p.admin_user_id) === String(u.id))} />
          ))}
        </div>
      )}
    </Panel>
  );
}

function PermissionCard({ user, rows }: { user: PermUser; rows: PermRow[] }) {
  const { notify } = useAdmin();
  const [allowed, setAllowed] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.permission_key, r.is_allowed])));
  const save = async () => {
    try {
      await put(`/permissions/${user.id}`, { permissions: PERMISSIONS.map(([key]) => ({ key, allowed: Boolean(allowed[key]) })) });
      notify("Permissions saved.");
    } catch (x) {
      notify((x as Error).message, true);
    }
  };
  return (
    <article className="rounded-control border border-line p-4">
      <h3 className="font-semibold text-ink">
        {user.full_name} · {user.role}
      </h3>
      <p className="text-sm text-muted">
        {user.email} · {user.is_active ? "Active" : "Disabled"}
      </p>
      {user.role === "ADMIN" ? (
        <p className="mt-2 text-sm">Administrators have full access.</p>
      ) : (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {PERMISSIONS.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-wine-600" checked={Boolean(allowed[key])} onChange={(e) => setAllowed((a) => ({ ...a, [key]: e.target.checked }))} />
                {label}
              </label>
            ))}
          </div>
          <Btn tone="primary" className="mt-3" onClick={save}>
            Save permissions
          </Btn>
        </>
      )}
    </article>
  );
}

type Log = { id: number; created_at: string; actor_name?: string; action: string; entity_type: string; entity_id: string; details?: unknown };

export function Activity() {
  const { refreshKey } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ logs: Log[] }>("/audit-log", [refreshKey]);
  const traffic = useAdminData<{ summary: { sessions: number; today_sessions: number } }>("/visitors", [refreshKey]);
  return (
    <Panel eyebrow="Admin audit trail" title="Activity Logs" description="Who changed what in the admin, newest first.">
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-control border border-line bg-surface px-4 py-3"><p className="text-xs text-muted">Total visitor sessions</p><p className="mt-1 text-xl font-semibold text-ink">{Number(traffic.data?.summary.sessions ?? 0).toLocaleString("en-IN")}</p></div>
        <div className="rounded-control border border-line bg-surface px-4 py-3"><p className="text-xs text-muted">Visitor sessions today</p><p className="mt-1 text-xl font-semibold text-ink">{Number(traffic.data?.summary.today_sessions ?? 0).toLocaleString("en-IN")}</p></div>
      </div>
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (
        <DataTable headers={["When", "Staff", "Action", "Record type", "Record ID", "Details"]} empty="No activity recorded yet.">
          {(data?.logs ?? []).map((l, i) => (
            <tr key={l.id ?? i}>
              <td className="whitespace-nowrap">{new Date(l.created_at).toLocaleString("en-IN")}</td>
              <td>{l.actor_name || "System"}</td>
              <td>{l.action}</td>
              <td>{l.entity_type}</td>
              <td>{l.entity_id}</td>
              <td>
                <code className="block max-w-md truncate text-xs" title={JSON.stringify(l.details || {})}>
                  {JSON.stringify(l.details || {})}
                </code>
              </td>
            </tr>
          ))}
        </DataTable>
      )}
    </Panel>
  );
}
