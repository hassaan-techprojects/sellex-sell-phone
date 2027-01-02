"use client";

import { useState, type FormEvent } from "react";
import { useAdmin } from "../shell";
import { dateOnly, del, money, patch, post, text, useAdminData } from "../lib";
import { useApplicationOptions } from "./followups";
import { Btn, DataTable, ErrorNote, FormGrid, Input, Label, Loading, Panel, Select, StatCard } from "../ui";

// Shared submit handler: posts the form's fields, then resets and reloads.
function useFormSubmit(path: string, done: string, after: () => void) {
  const { notify } = useAdmin();
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await post(path, Object.fromEntries(new FormData(form)));
      form.reset();
      notify(done);
      after();
    } catch (x) {
      notify((x as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  return { submit, busy };
}

type Purchase = {
  id: number;
  purchased_at: string;
  request_id_snapshot?: string;
  full_name?: string;
  mobile_number?: string;
  brand: string;
  model: string;
  storage: string;
  purchase_price: number | string;
  payment_status: string;
  accessories_received?: string;
  device_identifier_last4?: string;
  inventory_status?: string;
};

export function Purchases() {
  const { refreshKey } = useAdmin();
  const options = useApplicationOptions([refreshKey]);
  const { data, error, loading, reload } = useAdminData<{ purchases: Purchase[] }>("/purchases", [refreshKey]);
  const { submit, busy } = useFormSubmit("/purchases", "Purchase recorded and inventory item created.", reload);

  return (
    <Panel
      eyebrow="Phone buying records"
      title="Purchases"
      description="Record the actual amount paid to a customer. This creates an inventory item and moves the linked application to Purchased."
    >
      <FormGrid onSubmit={submit} className="mb-6">
        <Label label="Sell application" className="sm:col-span-2">
          <Select name="sellRequestId" required>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Label>
        <Label label="Actual purchase price (₹)">
          <Input name="purchasePrice" type="number" min="0" step="1" required />
        </Label>
        <Label label="Payment status">
          <Select name="paymentStatus" defaultValue="PENDING">
            <option>PENDING</option>
            <option>PAID</option>
            <option>PARTIAL</option>
          </Select>
        </Label>
        <Label label="Payment method">
          <Input name="paymentMethod" placeholder="UPI / Bank / Cash" />
        </Label>
        <Label label="Accessories received">
          <Input name="accessoriesReceived" placeholder="Charger, box, cable…" />
        </Label>
        <Label label="IMEI / serial, last 4 characters">
          <Input name="deviceIdentifierLast4" maxLength={4} pattern="[A-Za-z0-9]{4}" placeholder="Optional; last 4 only" />
        </Label>
        <Label label="Notes">
          <Input name="notes" placeholder="Optional" />
        </Label>
        <Btn type="submit" tone="primary" disabled={busy || !options.length}>
          Record purchase
        </Btn>
      </FormGrid>

      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (
        <DataTable headers={["Date", "Request", "Customer", "Phone", "Device", "Purchase price", "Payment", "Accessories", "Identifier (last 4)", "Inventory"]} empty="No purchases recorded yet.">
          {(data?.purchases ?? []).map((p) => (
            <tr key={p.id}>
              <td>{dateOnly(p.purchased_at)}</td>
              <td>{text(p.request_id_snapshot)}</td>
              <td>{text(p.full_name)}</td>
              <td>{text(p.mobile_number)}</td>
              <td>{`${p.brand} ${p.model} ${p.storage}`}</td>
              <td>{money(p.purchase_price)}</td>
              <td>{p.payment_status}</td>
              <td>{text(p.accessories_received)}</td>
              <td>{text(p.device_identifier_last4)}</td>
              <td>{p.inventory_status || "INSPECTION"}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Panel>
  );
}

type InventoryItem = {
  id: number;
  brand: string;
  model: string;
  storage: string;
  full_name?: string;
  request_id_snapshot?: string;
  purchase_price: number | string;
  days_in_stock: number;
  inventory_status: string;
  repair_cost: number | string;
  other_cost: number | string;
  resale_price: number | string | null;
  device_identifier_last4?: string;
  accessories_received?: string;
  condition_notes?: string;
};

const INVENTORY_STATUSES = ["INSPECTION", "REPAIR", "READY", "SOLD", "WRITTEN_OFF"];

export function Inventory() {
  const { refreshKey } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ inventory: InventoryItem[] }>("/inventory", [refreshKey]);
  return (
    <Panel
      eyebrow="Device stock control"
      title="Inventory"
      description="Track each purchased phone through inspection, repair, ready for resale and sold. Costs are recorded against the individual device."
    >
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (data?.inventory ?? []).length ? (
        <div className="grid gap-3">
          {(data?.inventory ?? []).map((item) => (
            <InventoryRow key={item.id} item={item} onSaved={reload} />
          ))}
        </div>
      ) : (
        <p className="rounded-control border border-dashed border-line p-6 text-center text-sm text-muted">No phones in stock yet. Recording a purchase adds one.</p>
      )}
    </Panel>
  );
}

function InventoryRow({ item, onSaved }: { item: InventoryItem; onSaved: () => void }) {
  const { notify } = useAdmin();
  const [v, setV] = useState({
    status: item.inventory_status,
    repairCost: String(item.repair_cost ?? 0),
    otherCost: String(item.other_cost ?? 0),
    resalePrice: item.resale_price === null || item.resale_price === undefined ? "" : String(item.resale_price),
    notes: item.condition_notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    try {
      await patch(`/inventory/${item.id}`, v);
      notify("Inventory updated.");
      onSaved();
    } catch (x) {
      notify((x as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const label = `${item.brand} ${item.model} ${item.storage}`;
  return (
    <section className="rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink">{label}</h3>
          <p className="mt-1 text-sm text-muted">{item.full_name || "Customer not available"} · {item.request_id_snapshot || "No request ID"}</p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm text-muted">
          <span>Purchase: <strong className="text-ink">{money(item.purchase_price)}</strong></span>
          <span>In stock: <strong className="text-ink">{item.days_in_stock} days</strong></span>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Label label="Inventory status">
          <Select value={v.status} onChange={set("status")} aria-label={`Status of ${label}`}>
            {INVENTORY_STATUSES.map((status) => <option key={status}>{status}</option>)}
          </Select>
        </Label>
        <Label label="Repair cost (₹)">
          <Input type="number" min="0" value={v.repairCost} onChange={set("repairCost")} aria-label="Repair cost" />
        </Label>
        <Label label="Other cost (₹)">
          <Input type="number" min="0" value={v.otherCost} onChange={set("otherCost")} aria-label="Other cost" />
        </Label>
        <Label label="Resale price (₹)">
          <Input type="number" min="0" value={v.resalePrice} onChange={set("resalePrice")} aria-label="Resale price" />
        </Label>
        <Label label="IMEI / serial (last 4)">
          <Input value={item.device_identifier_last4 || "—"} disabled aria-label="Identifier last 4" />
        </Label>
        <Label label="Accessories received">
          <Input value={item.accessories_received || "—"} disabled aria-label="Accessories received" />
        </Label>
        <Label label="Condition notes" className="sm:col-span-2 lg:col-span-3">
          <Input value={v.notes} onChange={set("notes")} aria-label="Condition notes" />
        </Label>
      </div>
      <div className="mt-3 flex justify-end">
        <Btn tone="primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</Btn>
      </div>
    </section>
  );
}

type Finance = { purchase_spend: number; repair_and_other_cost: number; recorded_expenses: number; resale_revenue: number; net_profit: number; unsold_units: number };
type Expense = { id: number; expense_date: string; category: string; amount: number | string; request_id_snapshot?: string; brand?: string; model?: string; description?: string };

export function FinancePage() {
  const { refreshKey, notify } = useAdmin();
  const [deleting, setDeleting] = useState<number | null>(null);
  const finance = useAdminData<{ finance: Finance }>("/finance", [refreshKey]);
  const expenses = useAdminData<{ expenses: Expense[] }>("/expenses", [refreshKey]);
  const purchases = useAdminData<{ purchases: Purchase[] }>("/purchases", [refreshKey]);
  const reloadAll = () => {
    finance.reload();
    expenses.reload();
  };
  const { submit, busy } = useFormSubmit("/expenses", "Expense saved.", reloadAll);
  const x = finance.data?.finance;

  return (
    <>
      {finance.error ? (
        <ErrorNote message={finance.error} onRetry={finance.reload} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Purchase spend" value={x ? money(x.purchase_spend) : "…"} />
          <StatCard label="Repair & other device costs" value={x ? money(x.repair_and_other_cost) : "…"} />
          <StatCard label="Recorded expenses" value={x ? money(x.recorded_expenses) : "…"} />
          <StatCard label="Resale revenue" value={x ? money(x.resale_revenue) : "…"} />
          <StatCard label="Realized net profit / loss" value={x ? money(x.net_profit) : "…"} />
          <StatCard label="Unsold inventory" value={x ? x.unsold_units : "…"} />
        </div>
      )}
      <Panel
        eyebrow="Financial control centre"
        title="Record an expense"
        description="For accurate profit, record each device repair or other cost in Inventory or in Expenses, not in both places."
      >
        <FormGrid onSubmit={submit} className="mb-6">
          <Label label="Category">
            <Input name="category" required placeholder="Repair / Delivery / Other" />
          </Label>
          <Label label="Amount (₹)">
            <Input name="amount" type="number" min="0" step="1" required />
          </Label>
          <Label label="Date">
            <Input name="date" type="date" />
          </Label>
          <Label label="Link purchase (optional)">
            <Select name="purchaseId" defaultValue="">
              <option value="">General expense</option>
              {(purchases.data?.purchases ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {`${p.request_id_snapshot ?? ""} · ${p.brand} ${p.model}`}
                </option>
              ))}
            </Select>
          </Label>
          <Label label="Description" className="sm:col-span-2 lg:col-span-3">
            <Input name="description" placeholder="Optional" />
          </Label>
          <Btn type="submit" tone="primary" disabled={busy}>
            Save expense
          </Btn>
        </FormGrid>
        {expenses.error ? (
          <ErrorNote message={expenses.error} onRetry={expenses.reload} />
        ) : expenses.loading && !expenses.data ? (
          <Loading />
        ) : (
          <DataTable headers={["Date", "Category", "Amount", "Linked device", "Description", ""]} empty="No expenses recorded yet.">
            {(expenses.data?.expenses ?? []).map((e) => (
              <tr key={e.id}>
                <td>{dateOnly(e.expense_date)}</td>
                <td>{e.category}</td>
                <td>{money(e.amount)}</td>
                <td>{[e.request_id_snapshot || "General", e.brand, e.model].filter(Boolean).join(" ")}</td>
                <td>{text(e.description)}</td>
                <td>
                  <Btn tone="danger" disabled={deleting === e.id} onClick={async () => {
                    if (!confirm("Delete this " + e.category + " expense of " + money(e.amount) + "? This will update the finance totals.")) return;
                    setDeleting(e.id);
                    try { await del("/expenses/" + e.id); notify("Expense deleted."); reloadAll(); }
                    catch (x) { notify((x as Error).message, true); }
                    finally { setDeleting(null); }
                  }}>
                    {deleting === e.id ? "Deleting…" : "Delete"}
                  </Btn>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </>
  );
}

type Partner = { id: number; partner_name: string; partner_type: string; phone?: string; email?: string; city?: string; commission_type: string; commission_value: number | string; is_active: boolean };

export function Partners() {
  const { refreshKey, notify } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ partners: Partner[] }>("/partners", [refreshKey]);
  const { submit, busy } = useFormSubmit("/partners", "Partner added.", reload);
  const toggle = async (p: Partner) => {
    try {
      await patch(`/partners/${p.id}`, { isActive: !p.is_active });
      notify("Partner access updated.");
      reload();
    } catch (x) {
      notify((x as Error).message, true);
    }
  };
  return (
    <Panel eyebrow="Partner network" title="Partners" description="Businesses or people you work with, and the commission each one earns.">
      <FormGrid onSubmit={submit} className="mb-6">
        <Label label="Partner name">
          <Input name="name" required />
        </Label>
        <Label label="Phone">
          <Input name="phone" />
        </Label>
        <Label label="Email">
          <Input name="email" type="email" />
        </Label>
        <Label label="City">
          <Input name="city" />
        </Label>
        <Label label="Partner type">
          <Input name="partnerType" defaultValue="REFERRAL" />
        </Label>
        <Label label="Commission type">
          <Select name="commissionType" defaultValue="FIXED">
            <option>FIXED</option>
            <option>PERCENT</option>
          </Select>
        </Label>
        <Label label="Commission value">
          <Input name="commissionValue" type="number" min="0" step="0.01" defaultValue="0" />
        </Label>
        <Label label="Notes">
          <Input name="notes" />
        </Label>
        <Btn type="submit" tone="primary" disabled={busy}>
          Add partner
        </Btn>
      </FormGrid>
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (
        <DataTable headers={["Partner", "Type", "Phone", "Email", "City", "Commission", "Status", ""]} empty="No partners added yet.">
          {(data?.partners ?? []).map((p) => (
            <tr key={p.id}>
              <td>{p.partner_name}</td>
              <td>{p.partner_type}</td>
              <td>{text(p.phone)}</td>
              <td>{text(p.email)}</td>
              <td>{text(p.city)}</td>
              <td>{p.commission_type === "PERCENT" ? `${p.commission_value}%` : money(p.commission_value)}</td>
              <td>{p.is_active ? "Active" : "Disabled"}</td>
              <td>
                <Btn onClick={() => toggle(p)}>{p.is_active ? "Disable" : "Enable"}</Btn>
              </td>
            </tr>
          ))}
        </DataTable>
      )}
    </Panel>
  );
}
