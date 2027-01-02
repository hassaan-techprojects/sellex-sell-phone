"use client";

import { useState } from "react";
import { useAdmin } from "../shell";
import { adminApi, downloadBlob, useStatuses } from "../lib";
import { Btn, DataTable, Empty, Input, Label, Panel, Select } from "../ui";

const COLUMNS: [string, string][] = [
  ["request_id", "Request ID"], ["request_status", "Status"], ["created_at", "Submitted"], ["quoted_price", "Quoted price"],
  ["final_price", "Final price"], ["customer_id", "Customer ID"], ["full_name", "Customer name"], ["mobile_number", "Mobile"],
  ["email", "Email"], ["city", "City"], ["customer_created_at", "Customer since"], ["phone_verified", "Phone verified"], ["brand", "Brand"], ["model", "Model"], ["storage", "Storage"], ["area", "Area"],
  ["pincode", "PIN code"], ["overall_answers", "Overall answers"], ["physical_answers", "Physical answers"],
  ["functional_issues", "Functional issues"], ["warranty", "Warranty"], ["has_fault", "Fault reported"],
];

const OPERATIONS: [string, string][] = [
  ["purchases", "Purchases detail"], ["monthly_purchases", "Monthly purchase summary"], ["inventory", "Inventory & device margin"],
  ["expenses", "Expenses"], ["followups", "Customer follow-ups"], ["brand_model_summary", "Brand & model summary"],
  ["city_summary", "City-wise summary"], ["conversion_summary", "Conversion report"], ["daily_applications", "Daily applications"],
  ["partners", "Partners"], ["profit", "Profit & loss summary"],
];

export function Reports() {
  return (
    <>
      <ApplicationReport />
      <OperationsReport />
    </>
  );
}

function ApplicationReport() {
  const { notify } = useAdmin();
  const { active } = useStatuses();
  const [f, setF] = useState({ status: "", date: "", from: "", to: "", customer: "", request: "" });
  const [cols, setCols] = useState<Set<string>>(new Set(COLUMNS.map(([k]) => k)));
  const [busy, setBusy] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const download = async (format: "xlsx" | "pdf") => {
    const params = new URLSearchParams({ format });
    if (cols.size) params.set("columns", [...cols].join(","));
    if (f.status) params.set("status", f.status);
    if (f.date) {
      params.set("from", f.date);
      params.set("to", f.date);
    } else {
      if (f.from) params.set("from", f.from);
      if (f.to) params.set("to", f.to);
    }
    if (f.customer.trim()) params.set("customer_id", f.customer.trim());
    if (f.request.trim()) params.set("request_id", f.request.trim());
    setBusy(format);
    try {
      const r = await fetch("/api/admin/export?" + params.toString(), { credentials: "include" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.message || "Export failed.");
      }
      downloadBlob(await r.blob(), format === "xlsx" ? "sellex-applications.xlsx" : "sellex-applications.pdf");
      notify(format === "xlsx" ? "Excel report downloaded." : "PDF report downloaded.");
    } catch (x) {
      notify((x as Error).message, true);
    } finally {
      setBusy("");
    }
  };

  return (
    <Panel
      eyebrow="Report centre"
      title="Application reports"
      description="Export one date, a date range, one customer, one request, one status, or all records. Missing values are left blank."
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Label label="Status">
          <Select value={f.status} onChange={set("status")}>
            <option value="">All statuses</option>
            {active.map((s) => (
              <option key={s.id}>{s.name}</option>
            ))}
          </Select>
        </Label>
        <Label label="Exact date">
          <Input type="date" value={f.date} onChange={set("date")} />
        </Label>
        <Label label="From date">
          <Input type="date" value={f.from} onChange={set("from")} disabled={Boolean(f.date)} />
        </Label>
        <Label label="To date">
          <Input type="date" value={f.to} onChange={set("to")} disabled={Boolean(f.date)} />
        </Label>
        <Label label="Customer ID">
          <Input value={f.customer} onChange={set("customer")} placeholder="e.g. BL56NP40" />
        </Label>
        <Label label="Request ID">
          <Input value={f.request} onChange={set("request")} placeholder="Optional request ID" />
        </Label>
      </div>
      <fieldset className="mt-5">
        <legend className="mb-2 font-semibold text-ink">Choose report columns</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {COLUMNS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-wine-600"
                checked={cols.has(key)}
                onChange={(e) =>
                  setCols((c) => {
                    const next = new Set(c);
                    if (e.target.checked) next.add(key);
                    else next.delete(key);
                    return next;
                  })
                }
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-5 flex flex-wrap gap-2">
        <Btn tone="primary" disabled={Boolean(busy)} onClick={() => download("xlsx")}>
          {busy === "xlsx" ? "Preparing…" : "Download Excel"}
        </Btn>
        <Btn disabled={Boolean(busy)} onClick={() => download("pdf")}>
          {busy === "pdf" ? "Preparing…" : "Download PDF"}
        </Btn>
      </div>
    </Panel>
  );
}

function OperationsReport() {
  const { notify } = useAdmin();
  const [type, setType] = useState("purchases");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState<{ type: string; query: string; columns: string[]; rows: Record<string, unknown>[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const query = () => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    return p.toString();
  };

  const preview = async () => {
    const q = query();
    setBusy(true);
    try {
      const d = await adminApi<{ columns: string[]; rows: Record<string, unknown>[] }>(`/reports/operations/${encodeURIComponent(type)}${q ? "?" + q : ""}`);
      setResult({ type, query: q, columns: d.columns ?? [], rows: d.rows ?? [] });
    } catch (x) {
      setResult(null);
      notify((x as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const exportUrl = (format: "xlsx" | "pdf") =>
    result ? `/api/admin/reports/operations/${encodeURIComponent(result.type)}/export/${format}${result.query ? "?" + result.query : ""}` : "#";

  const nice = (k: string) => k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

  return (
    <Panel eyebrow="Business reports" title="Purchases, inventory and finance reports" description="Preview business records, then download them as Excel or PDF.">
      <div className="grid gap-3 sm:grid-cols-3">
        <Label label="Report type">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            {OPERATIONS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Label>
        <Label label="From date">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Label>
        <Label label="To date">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn tone="primary" disabled={busy} onClick={preview}>
          {busy ? "Loading…" : "Generate preview"}
        </Btn>
        <a href={exportUrl("xlsx")} aria-disabled={!result} className={result ? "inline-flex min-h-9 items-center rounded-control border border-line px-3.5 text-sm font-semibold hover:bg-wine-50" : "pointer-events-none inline-flex min-h-9 items-center rounded-control border border-line px-3.5 text-sm font-semibold opacity-50"}>
          Download Excel
        </a>
        <a href={exportUrl("pdf")} aria-disabled={!result} className={result ? "inline-flex min-h-9 items-center rounded-control border border-line px-3.5 text-sm font-semibold hover:bg-wine-50" : "pointer-events-none inline-flex min-h-9 items-center rounded-control border border-line px-3.5 text-sm font-semibold opacity-50"}>
          Download PDF
        </a>
      </div>
      <div className="mt-5">
        {result &&
          (result.rows.length ? (
            <DataTable headers={result.columns.map(nice)}>
              {result.rows.map((row, i) => (
                <tr key={i}>
                  {result.columns.map((k) => (
                    <td key={k}>{cell(row[k])}</td>
                  ))}
                </tr>
              ))}
            </DataTable>
          ) : (
            <Empty>No records found for this report and date range.</Empty>
          ))}
      </div>
    </Panel>
  );
}
