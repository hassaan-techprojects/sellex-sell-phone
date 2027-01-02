"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "../shell";
import { patch, post, text, useAdminData } from "../lib";
import type { Application } from "./orders";
import { ContactButtons } from "../sales";
import { Btn, DataTable, ErrorNote, FormGrid, Input, Label, Loading, Panel, Select, StatusTile } from "../ui";

// Order choices for the "new call reminder" form.
export function useApplicationOptions(deps: unknown[] = []) {
  const { data } = useAdminData<{ applications: Application[] }>("/applications", deps);
  return (data?.applications ?? []).map((a) => ({
    value: String(a.id),
    label: `${a.request_id} · ${a.full_name} · ${a.device_details?.brand ?? ""} ${a.device_details?.model ?? ""}`,
  }));
}

type Followup = {
  id: number;
  sell_request_id: number;
  due_at: string;
  priority: string;
  request_id: string;
  request_status?: string;
  full_name: string;
  mobile_number: string;
  note?: string;
  status: string;
  device_details?: { brand?: string; model?: string };
};

const whenOf = (due: string) => {
  const d = new Date(due);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return d < new Date() ? "overdue" : d < end ? "today" : "upcoming";
};

export function Followups() {
  const { refreshKey, notify } = useAdmin();
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState("PENDING");
  const options = useApplicationOptions([refreshKey]);
  const { data, error, loading, reload } = useAdminData<{ followups: Followup[] }>(`/followups?status=${filter}`, [refreshKey]);
  const [busy, setBusy] = useState(false);
  const [when, setWhen] = useState("all");
  useEffect(() => {
    if (searchParams?.get("filter") === "overdue") {
      setFilter("PENDING");
      setWhen("overdue");
    }
  }, [searchParams]);
  const all = useMemo(() => data?.followups ?? [], [data]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { overdue: 0, today: 0, upcoming: 0 };
    all.forEach((x) => (c[whenOf(x.due_at)] += 1));
    return c;
  }, [all]);
  const rows = filter === "PENDING" && when !== "all" ? all.filter((x) => whenOf(x.due_at) === when) : all;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setBusy(true);
    try {
      await post("/followups", { ...f, dueAt: new Date(f.dueAt).toISOString() });
      form.reset();
      notify("Call reminder added.");
      reload();
    } catch (x) {
      notify((x as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const update = async (id: number, status: string) => {
    try {
      await patch(`/followups/${id}`, { status });
      notify(status === "COMPLETED" ? "Marked as done." : "Reminder cancelled.");
      reload();
    } catch (x) {
      notify((x as Error).message, true);
    }
  };

  return (
    <>
    {filter === "PENDING" && (
      <div className="grid gap-3 sm:grid-cols-4">
        <StatusTile label="All pending" count={loading && !data ? "…" : all.length} color="#171316" active={when === "all"} onClick={() => setWhen("all")} />
        <StatusTile label="Overdue" count={counts.overdue} color="#b42318" active={when === "overdue"} onClick={() => setWhen("overdue")} />
        <StatusTile label="Due today" count={counts.today} color="#b54708" active={when === "today"} onClick={() => setWhen("today")} />
        <StatusTile label="Upcoming" count={counts.upcoming} color="#175cd3" active={when === "upcoming"} onClick={() => setWhen("upcoming")} />
      </div>
    )}
    <Panel
      title="Calls & tasks"
      description="Every call reminder for every order, overdue first. Reminders stay here until they're done or cancelled."
    >
      <FormGrid onSubmit={submit} className="mb-6 lg:grid-cols-5">
        <Label label="Order" className="lg:col-span-2">
          <Select name="sellRequestId" required>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Label>
        <Label label="Call date and time">
          <Input name="dueAt" type="datetime-local" required />
        </Label>
        <Label label="Priority">
          <Select name="priority" defaultValue="MEDIUM">
            <option>MEDIUM</option>
            <option>HIGH</option>
            <option>LOW</option>
          </Select>
        </Label>
        <Label label="Call note">
          <Input name="note" placeholder="What should be discussed?" />
        </Label>
        <Btn type="submit" tone="primary" disabled={busy || !options.length}>
          Add call reminder
        </Btn>
      </FormGrid>

      <div className="mb-3 max-w-xs">
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show reminders">
          <option value="PENDING">Pending</option>
          <option value="COMPLETED">Done</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
      </div>

      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (
        <DataTable headers={["Due", "Priority", "Order", "Customer", "Contact", "Note", "Action"]} empty={filter === "PENDING" ? "You're all caught up. No calls waiting." : "Nothing here yet."}>
          {rows.map((f) => {
            const overdue = f.status === "PENDING" && new Date(f.due_at) < new Date();
            return (
              <tr key={f.id}>
                <td>
                  {new Date(f.due_at).toLocaleString("en-IN")}
                  {overdue && <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">Overdue</span>}
                </td>
                <td>{f.priority}</td>
                <td>
                  <Link href={`/admin/orders/${f.sell_request_id}`} className="font-semibold text-wine-600 hover:underline">
                    {f.request_id}
                  </Link>
                  {f.request_status && <small className="block text-xs text-muted">{f.request_status}</small>}
                </td>
                <td>
                  {f.full_name}
                  <small className="block text-xs text-muted">{f.mobile_number}</small>
                </td>
                <td>
                  <ContactButtons compact mobile={f.mobile_number} name={f.full_name} requestId={f.request_id} device={[f.device_details?.brand, f.device_details?.model].filter(Boolean).join(" ")} />
                </td>
                <td>{text(f.note)}</td>
                <td>
                  {f.status === "PENDING" ? (
                    <div className="flex gap-2">
                      <Btn tone="primary" onClick={() => update(f.id, "COMPLETED")}>
                        Mark done
                      </Btn>
                      <Btn onClick={() => update(f.id, "CANCELLED")}>Cancel</Btn>
                    </div>
                  ) : (
                    <span className="text-sm text-muted">{f.status === "COMPLETED" ? "Done" : "Cancelled"}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </Panel>
    </>
  );
}
