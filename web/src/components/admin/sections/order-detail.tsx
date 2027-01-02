"use client";

import { ArrowLeft, CalendarClock, Check, ExternalLink, MapPin, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useAdmin } from "../shell";
import { dateTime, money, patch, post, useAdminData, useStatuses } from "../lib";
import { ContactButtons, MoveDialog, needsDetails, STAGE_REASONS, STAGES, useStaffList, waitingFor, WaitingBadge, type MoveInput } from "../sales";
import { Btn, Empty, ErrorNote, Input, Loading, Select, StatusPill, Textarea } from "../ui";
import type { Device } from "./orders";

type Pricing = { upto: number; percent: number; price: number; applied?: { label: string; answer: string; percent: number }[] };
type Evaluation = {
  report?: [string, string, string][];
  pricing?: Pricing;
  overallQuestions?: { question?: string; title?: string; answer?: unknown }[];
  physicalGroups?: { question?: string; title?: string; answer?: unknown }[];
  functionalIssues?: (string | { label?: string })[];
  warranty?: { skipped?: boolean; value?: string; customAgeMonths?: number };
  convertedFromLead?: boolean;
};
type FullApplication = {
  id: number;
  request_id: string;
  request_status: string;
  stage_reason?: string | null;
  pickup_at?: string | null;
  pickup_note?: string | null;
  assigned_to?: number | null;
  followups?: { id: number; due_at: string; priority: string; note?: string | null; status: string }[];
  created_at: string;
  quoted_price?: number | string | null;
  final_price?: number | string | null;
  device_details?: Device;
  evaluation_summary?: Evaluation;
  photos?: { front?: string; back?: string };
  customer?: { id?: number; customer_id?: string; full_name?: string; mobile_number?: string; email?: string; city?: string; phone_verified?: boolean; created_at?: string };
  history?: { old_status?: string; new_status: string; actor_name?: string; created_at: string; reason?: string }[];
  notes?: { note: string; actor_name?: string; created_at: string }[];
};

const answerText = (v: unknown): string =>
  v === null || v === undefined || v === ""
    ? "—"
    : Array.isArray(v)
      ? v.map(answerText).join(", ") || "None"
      : typeof v === "object"
        ? String((v as { label?: string }).label || (v as { title?: string }).title || Object.entries(v as object).map(([k, x]) => `${k}: ${answerText(x)}`).join(", "))
        : String(v);

// The main path an order follows; Closed sits apart because it can happen at any step.
const PATH = STAGES.filter((s) => s !== "Closed");

export function Card({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-card border border-line bg-surface p-5 shadow-card", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-2 last:border-0">
      <dt className="shrink-0 text-sm text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-medium break-words text-ink">{children || "—"}</dd>
    </div>
  );
}

export function OrderDetail({ id }: { id: string }) {
  const router = useRouter();
  const { isAdmin, notify } = useAdmin();
  const staffList = useStaffList();
  const { all: statuses } = useStatuses();
  const { data, error, loading, reload } = useAdminData<{ application: FullApplication }>(`/applications/${id}`, []);
  const a = data?.application;
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [reminder, setReminder] = useState({ at: "", note: "" });
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      notify(done);
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  // Stage changes and notes together, newest first.
  const timeline = useMemo(() => {
    if (!a) return [];
    return [
      ...(a.history ?? []).map((h) => ({ kind: "stage" as const, at: h.created_at, who: h.actor_name || "System", title: `${h.old_status || "Created"} → ${h.new_status}`, body: h.reason })),
      ...(a.notes ?? []).map((n) => ({ kind: "note" as const, at: n.created_at, who: n.actor_name || "Staff", title: n.note, body: undefined })),
    ].sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
  }, [a]);

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading || !a) return <Loading label="Loading order…" />;

  const c = a.customer ?? {};
  const dev = a.device_details ?? {};
  const ev = a.evaluation_summary ?? {};
  const device = [dev.brand, dev.model].filter(Boolean).join(" ") || "Phone";
  const stepIndex = PATH.indexOf(a.request_status as (typeof PATH)[number]);
  const closed = a.request_status === "Closed";
  const waiting = waitingFor({ request_status: a.request_status, created_at: a.created_at, last_staff_action: (a.history ?? []).some((h) => h.actor_name) ? "yes" : null });

  const moveToStage = (st: string) => {
    if (needsDetails(st)) setMoveTo(st);
    else if (st !== a.request_status) act(() => patch(`/applications/${a.id}/status`, { status: st }), `Moved to ${st}.`);
  };

  return (
    <div className="grid gap-5">
      <div>
        <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-wine-600">
          <ArrowLeft className="size-4" aria-hidden /> Back to orders
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-wine-600">{a.request_id}</p>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {device}
              {dev.storage && <span className="text-muted"> · {dev.storage}</span>}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              {c.full_name} · Submitted {dateTime(a.created_at)}
              <WaitingBadge label={waiting} />
              {ev.convertedFromLead && <span className="rounded-full bg-info-soft px-2 py-0.5 text-[0.7rem] font-semibold text-info">From a lead</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ContactButtons mobile={c.mobile_number} name={c.full_name} requestId={a.request_id} device={device} />
            {isAdmin && (
              <Btn
                tone="danger"
                disabled={busy}
                onClick={() => {
                  if (!confirm("Delete this application from active records? It will be archived and retained for audit history.")) return;
                  act(async () => {
                    await post(`/applications/${a.id}/archive`);
                    router.push("/admin/orders");
                  }, "Application removed from active records.");
                }}
              >
                Delete application
              </Btn>
            )}
          </div>
        </div>
      </div>

      <section className="rounded-card border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-ink">Stage</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={a.request_status} disabled={busy} onChange={(e) => moveToStage(e.target.value)} aria-label="Change application status" className="min-w-44">
              {statuses.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
            </Select>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMoveTo("Closed")}
              className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", closed ? "bg-night text-white" : "border border-line text-muted hover:border-danger hover:text-danger")}
            >
              {closed ? "Closed" : "Close order"}
            </button>
          </div>
        </div>
        <ol className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PATH.map((st, i) => {
            const done = !closed && stepIndex > i;
            const current = !closed && stepIndex === i;
            return (
              <li key={st}>
                <button
                  type="button"
                  disabled={busy || (current && !STAGE_REASONS[st] && st !== "Pickup booked")}
                  onClick={() => moveToStage(st)}
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "flex w-full flex-col items-start gap-1.5 rounded-control border p-2.5 text-left transition-colors",
                    current ? "border-wine-600 bg-wine-50" : done ? "border-line bg-canvas" : "border-line hover:border-wine-300 hover:bg-wine-50",
                  )}
                >
                  <span className={cn("grid size-6 place-items-center rounded-full text-xs font-bold", current ? "bg-wine-600 text-white" : done ? "bg-success text-white" : "bg-canvas text-muted ring-1 ring-line")}>
                    {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
                  </span>
                  <span className={cn("text-sm font-semibold", current ? "text-wine-700" : "text-ink")}>{st}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {(a.stage_reason || (a.request_status === "Pickup booked" && a.pickup_at)) && (
          <p className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
            {a.stage_reason && (
              <span>
                Reason: <strong className="text-ink">{a.stage_reason}</strong>
              </span>
            )}
            {a.request_status === "Pickup booked" && a.pickup_at && (
              <span className="inline-flex items-center gap-1 font-semibold text-wine-600">
                <CalendarClock className="size-4" aria-hidden /> Pickup {dateTime(a.pickup_at)}
                {a.pickup_note && <span className="font-normal text-muted"> · {a.pickup_note}</span>}
              </span>
            )}
          </p>
        )}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          <Card title="Price">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Get up to", ev.pricing ? money(ev.pricing.upto) : "—"],
                ["Offer shown", money(a.quoted_price)],
                ["Price paid", money(a.final_price)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-control bg-canvas px-4 py-3">
                  <p className="text-xs text-muted">{label}</p>
                  <p className="font-display text-xl font-bold text-ink">{value}</p>
                </div>
              ))}
            </div>

          </Card>

          {ev.pricing && (
            <Card title="Deduction breakdown">
              <div className="mb-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-control bg-canvas p-3">
                  <p className="text-xs text-muted">Total deduction</p>
                  <p className="mt-1 text-xl font-bold text-danger">{Number(ev.pricing.percent || 0)}%</p>
                </div>
                <div className="rounded-control bg-canvas p-3">
                  <p className="text-xs text-muted">Base value</p>
                  <p className="mt-1 text-xl font-bold text-ink">{money(ev.pricing.upto)}</p>
                </div>
                <div className="rounded-control bg-canvas p-3">
                  <p className="text-xs text-muted">Final offer</p>
                  <p className="mt-1 text-xl font-bold text-ink">{money(ev.pricing.price)}</p>
                </div>
              </div>
              {ev.pricing.applied?.length ? (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {ev.pricing.applied.map((item, index) => (
                    <li key={index} className="grid gap-2 rounded-control border border-line bg-surface p-4">
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-sm font-semibold leading-6 text-ink">{item.label}</span>
                        <span className="shrink-0 rounded-full bg-danger-soft px-2.5 py-1 text-sm font-bold text-danger">−{item.percent}%</span>
                      </div>
                      <p className="text-sm leading-6 text-muted">Customer answer: {item.answer}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No deductions were applied to this offer.</p>
              )}
            </Card>
          )}

          <Card title="Phone photos">
            <div className="grid gap-3 sm:grid-cols-2">
              <Photo label="Front" url={a.photos?.front} />
              <Photo label="Back" url={a.photos?.back} />
            </div>
          </Card>

          <Card title="Condition answers">
            <dl>
              {ev.report?.length ? (
                ev.report.map((r, i) => (
                  <Row key={i} label={`${r[0]}: ${r[1]}`}>
                    {r[2]}
                  </Row>
                ))
              ) : ev.overallQuestions || ev.physicalGroups ? (
                <>
                  {[...(ev.overallQuestions ?? []), ...(ev.physicalGroups ?? [])].map((x, i) => (
                    <Row key={i} label={x.question || x.title || "Question"}>
                      {answerText(x.answer)}
                    </Row>
                  ))}
                  <Row label="Functional issues">{(ev.functionalIssues ?? []).map((x) => (typeof x === "string" ? x : x.label)).join(", ") || "None recorded"}</Row>
                  <Row label="Warranty">{ev.warranty?.skipped ? "Skipped due to reported fault" : ev.warranty?.value === "custom" ? `${ev.warranty.customAgeMonths} months` : ev.warranty?.value}</Row>
                </>
              ) : (
                <p className="text-sm text-muted">No condition answers were recorded for this order.</p>
              )}
            </dl>
          </Card>

          <Card title="Activity">
            <div className="grid gap-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add an internal note for the team" aria-label="New note" rows={2} />
              <div className="flex justify-end">
                <Btn
                  tone="primary"
                  disabled={busy || !note.trim()}
                  onClick={() =>
                    act(async () => {
                      await post(`/applications/${a.id}/notes`, { note });
                      setNote("");
                    }, "Note added.")
                  }
                >
                  Add note
                </Btn>
              </div>
            </div>
            <ol className="mt-4 grid gap-3">
              {timeline.length === 0 && <li className="text-sm text-muted">No activity yet.</li>}
              {timeline.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", t.kind === "note" ? "bg-tag" : "bg-wine-600")} aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{t.title}</p>
                    {t.body && <p className="text-sm text-muted">{t.body}</p>}
                    <p className="text-xs text-muted">
                      {t.kind === "note" ? "Note by " : ""}
                      {t.who} · {dateTime(t.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="grid gap-5">
          <Card
            title="Customer"
            action={
              c.id ? (
                <Link href={`/admin/users?open=${c.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-wine-600 hover:underline">
                  Profile <ExternalLink className="size-3" aria-hidden />
                </Link>
              ) : null
            }
          >
            <dl>
              <Row label="Name">{c.full_name}</Row>
              <Row label="Customer ID">{c.customer_id}</Row>
              <Row label="Mobile">{c.mobile_number}</Row>
              <Row label="Gmail">{c.email}</Row>
              <Row label="Phone verified">{c.phone_verified ? "Yes" : "No"}</Row>
              <Row label="Joined">{dateTime(c.created_at).split(",")[0]}</Row>
            </dl>
          </Card>

          <Card title="Pickup location">
            <p className="flex gap-2 text-sm text-ink">
              <MapPin className="mt-0.5 size-4 shrink-0 text-wine-600" aria-hidden />
              <span>{[dev.area, dev.pincode, c.city || dev.city].filter(Boolean).join(", ") || "Not recorded"}</span>
            </p>
          </Card>

          <Card title="Owner">
            <Select
              value={a.assigned_to ? String(a.assigned_to) : ""}
              disabled={busy}
              onChange={(e) => act(() => patch(`/applications/${a.id}/assign`, { adminUserId: e.target.value || null }), "Owner updated.")}
              aria-label="Owner"
            >
              <option value="">Unassigned</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name}
                </option>
              ))}
            </Select>
          </Card>

          <Card title="Calls & tasks">
            {(a.followups ?? []).length > 0 ? (
              <ul className="mb-3 grid gap-2 text-sm">
                {(a.followups ?? []).map((fu) => {
                  const overdue = fu.status === "PENDING" && new Date(fu.due_at) < new Date();
                  return (
                    <li key={fu.id} className="rounded-control border border-line px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <strong className={overdue ? "text-danger" : "text-ink"}>{dateTime(fu.due_at)}</strong>
                        {fu.status === "PENDING" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => act(() => patch(`/followups/${fu.id}`, { status: "COMPLETED" }), "Marked as done.")}
                            className="text-xs font-semibold text-wine-600 hover:underline"
                          >
                            Mark done
                          </button>
                        ) : (
                          <StatusPill>{fu.status === "COMPLETED" ? "Done" : "Cancelled"}</StatusPill>
                        )}
                      </div>
                      {fu.note && <p className="text-muted">{fu.note}</p>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mb-3 text-sm text-muted">No call reminders yet.</p>
            )}
            <div className="grid gap-2">
              <Input type="datetime-local" value={reminder.at} onChange={(e) => setReminder((r) => ({ ...r, at: e.target.value }))} aria-label="Call reminder date and time" />
              <Input value={reminder.note} onChange={(e) => setReminder((r) => ({ ...r, note: e.target.value }))} placeholder="What the call is about (optional)" aria-label="Reminder note" />
              <Btn
                tone="primary"
                disabled={busy || !reminder.at}
                onClick={() =>
                  act(async () => {
                    await post("/followups", { sellRequestId: a.id, dueAt: new Date(reminder.at).toISOString(), priority: "MEDIUM", note: reminder.note });
                    setReminder({ at: "", note: "" });
                  }, "Call reminder added.")
                }
              >
                Add call reminder
              </Btn>
            </div>
          </Card>
        </div>
      </div>

      {moveTo && (
        <MoveDialog
          stage={moveTo}
          label={`${a.request_id} · ${c.full_name || "Customer"}`}
          onCancel={() => setMoveTo(null)}
          onConfirm={(input: MoveInput) => {
            const to = moveTo;
            setMoveTo(null);
            act(() => patch(`/applications/${a.id}/status`, { status: to, ...input }), `Moved to ${to}.`);
          }}
        />
      )}
    </div>
  );
}

function Photo({ label, url }: { label: string; url?: string }) {
  if (!url)
    return (
      <div>
        <p className="mb-1 text-sm font-medium text-muted">{label}</p>
        <Empty>
          <Smartphone className="mx-auto mb-1 size-5" aria-hidden />
          No photo uploaded
        </Empty>
      </div>
    );
  const isPdf = /\.pdf(?:\?|$)/i.test(url);
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-muted">{label}</p>
      {isPdf ? (
        <iframe src={url} title={`${label} photo`} className="h-72 w-full rounded-control border border-line" />
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer">
          {/* Signed links from private storage: plain img, not next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`${label} of the phone`} className="h-72 w-full rounded-control border border-line bg-canvas object-contain" />
        </a>
      )}
    </div>
  );
}
