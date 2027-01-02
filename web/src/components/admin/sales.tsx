"use client";

import { MessageCircle, Phone } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "@/lib/cn";
import { useAdminData } from "./lib";
import { Btn, Input, Label, Select, Textarea } from "./ui";

// Main customer lifecycle path; all operational statuses are available in ORDER_STATUSES.
export const ORDER_STATUSES = [
  "New", "Contacted", "Interested", "Not Interested", "Pickup booked", "Converted",
  "Inspected", "Expired", "Purchased", "Closed", "RNR", "Busy", "Switch-Off",
  "Reschedule", "Price-Issue", "Rejected", "Connected", "Device Issue",
] as const;
export const STAGES = ["New", "Contacted", "Interested", "Pickup booked", "Inspected", "Purchased", "Closed"] as const;

export const STAGE_REASONS: Record<string, string[]> = {
  Contacted: ["Spoke to customer", "Call back requested"],
  Interested: ["Customer interested", "Needs more time"],
  "Not Interested": ["Not interested", "Changed mind"],
  "RNR": ["No answer"],
  Busy: ["Line busy"],
  "Switch-Off": ["Phone switched off"],
  Reschedule: ["Call back later", "Pickup rescheduled"],
  "Price-Issue": ["Price too low", "Price negotiation"],
  "Device Issue": ["Device issue found"],
  Rejected: ["Phone rejected", "Duplicate request"],
  Inspected: ["Phone checked, price confirmed", "Price issue", "Phone issue found"],
  Closed: ["Not interested", "Price too low", "Phone rejected", "Expired", "Duplicate request"],
};

export type MoveInput = { stageReason?: string; pickupAt?: string; pickupNote?: string; reason?: string };

// A move needs a form when the stage has reasons, needs a pickup slot, or is a purchase.
export const needsDetails = (stage: string) => Boolean(STAGE_REASONS[stage]) || stage === "Pickup booked" || stage === "Purchased";

// Indian mobile numbers as digits with the 91 country code, for tel: and WhatsApp links.
export function phoneDigits(mobile?: string | null) {
  const d = String(mobile ?? "").replace(/\D/g, "");
  if (d.length === 10) return "91" + d;
  if (d.length === 12 && d.startsWith("91")) return d;
  return d.length >= 10 ? d : "";
}

export function ContactButtons({ mobile, name, requestId, device, compact }: { mobile?: string | null; name?: string; requestId?: string; device?: string; compact?: boolean }) {
  const digits = phoneDigits(mobile);
  if (!digits) return null;
  const message = `Hi ${name?.split(" ")[0] || "there"}, this is SellEx${device ? ` about your ${device}` : ""}${requestId ? ` (request ${requestId})` : ""}.`;
  const device_ = device || "phone";
  const hi = `Hi ${name?.split(" ")[0] || "there"},`;
  // Ready messages, adapted from the HoverUp WhatsApp templates.
  const templates: [string, string][] = [
    ["Arrange pickup", `${hi} when can we pick up your ${device_}? Please share a convenient time and address.`],
    ["Follow up", `${hi} are you still looking to sell your ${device_}? SellEx is ready to help.`],
    ["Keep ready", `${hi} please keep the charger, box and bill for your ${device_} ready, if you have them.`],
    ["Thank you", `${hi} thank you for selling your ${device_} to SellEx.`],
  ];
  const cls = compact
    ? "grid size-7 place-items-center rounded-full border border-line text-muted hover:border-wine-300 hover:text-wine-600"
    : "inline-flex min-h-9 items-center gap-1.5 rounded-control border border-line px-3 text-sm font-semibold text-ink hover:border-wine-300 hover:bg-wine-50";
  return (
    <span className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <a href={`tel:+${digits}`} className={cls} aria-label={`Call ${name || "customer"}`} title="Call">
        <Phone className={compact ? "size-3.5" : "size-4"} aria-hidden />
        {!compact && "Call"}
      </a>
      <a
        href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(cls, "hover:text-[#128c4b]")}
        aria-label={`WhatsApp ${name || "customer"}`}
        title="WhatsApp"
      >
        <MessageCircle className={compact ? "size-3.5" : "size-4"} aria-hidden />
        {!compact && "WhatsApp"}
      </a>
      {!compact && (
        <select
          aria-label="Send a ready message on WhatsApp"
          className="min-h-9 rounded-control border border-line bg-surface px-2 text-sm"
          value=""
          onChange={(e) => window.open(`https://wa.me/${digits}?text=${encodeURIComponent(e.target.value)}`, "_blank", "noopener")}
        >
          <option value="" disabled>Ready message…</option>
          {templates.map(([label, body]) => (
            <option key={label} value={body}>{label}</option>
          ))}
        </select>
      )}
    </span>
  );
}

// "Waiting" when a new request has had no staff action for over a day.
export function waitingFor(a: { request_status: string; created_at: string; last_staff_action?: string | null }) {
  if (a.request_status !== "New" || a.last_staff_action) return null;
  const hours = (Date.now() - new Date(a.created_at).getTime()) / 36e5;
  if (hours < 24) return null;
  return hours < 48 ? "Waiting 1 day" : `Waiting ${Math.floor(hours / 24)} days`;
}

export function WaitingBadge({ label }: { label: string | null }) {
  if (!label) return null;
  return <span className="inline-flex rounded-full bg-warning-soft px-2 py-0.5 text-[0.7rem] font-semibold text-warning">{label}</span>;
}

export type StaffOption = { id: number; full_name: string; role: string };
export function useStaffList() {
  const { data } = useAdminData<{ staff: StaffOption[] }>("/staff-list", []);
  return data?.staff ?? [];
}

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

// Asks for what a stage needs: a reason, a pickup slot, or a reminder about purchases.
export function MoveDialog({ stage, label, onConfirm, onCancel }: { stage: string; label: string; onConfirm: (v: MoveInput) => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const reasons = STAGE_REASONS[stage];
  const [reason, setReason] = useState(reasons?.[0] ?? "");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(11, 0, 0, 0);
  const [pickupAt, setPickupAt] = useState(localInput(tomorrow));

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    onConfirm({
      stageReason: reasons ? reason : undefined,
      pickupAt: stage === "Pickup booked" ? new Date(pickupAt).toISOString() : undefined,
      pickupNote: stage === "Pickup booked" ? f.pickupNote : undefined,
      reason: f.note || undefined,
    });
  };

  return (
    <dialog
      ref={ref}
      onClose={onCancel}
      aria-labelledby="move-title"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-card bg-surface p-0 text-ink shadow-lift backdrop:bg-black/40"
    >
      <form onSubmit={submit} className="grid gap-4 p-5">
        <div>
          <h2 id="move-title" className="font-display text-lg font-bold">
            Move to {stage}
          </h2>
          <p className="text-sm text-muted">{label}</p>
        </div>
        {reasons && (
          <Label label="Reason">
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </Label>
        )}
        {stage === "Pickup booked" && (
          <>
            <Label label="Pickup date and time">
              <Input type="datetime-local" required value={pickupAt} onChange={(e) => setPickupAt(e.target.value)} />
            </Label>
            <Label label="Pickup note (optional)">
              <Input name="pickupNote" maxLength={500} placeholder="Landmark, gate number, best time to call" />
            </Label>
          </>
        )}
        {stage === "Purchased" && (
          <p className="rounded-control bg-info-soft px-3 py-2 text-sm text-info">To record the price you paid and add the phone to stock, use Purchases instead.</p>
        )}
        <Label label="Note (optional)">
          <Textarea name="note" maxLength={2000} rows={2} placeholder="Anything the team should know" />
        </Label>
        <div className="flex justify-end gap-2">
          <Btn onClick={() => ref.current?.close()}>Cancel</Btn>
          <Btn type="submit" tone="primary">
            Move to {stage}
          </Btn>
        </div>
      </form>
    </dialog>
  );
}
