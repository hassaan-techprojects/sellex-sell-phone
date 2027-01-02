"use client";

import { CalendarClock } from "lucide-react";
import { useMemo, useState, type DragEvent } from "react";
import { cn } from "@/lib/cn";
import { useAdmin } from "./shell";
import { dateTime, money, patch, useStatuses } from "./lib";
import { ContactButtons, MoveDialog, needsDetails, STAGES, waitingFor, WaitingBadge, type MoveInput } from "./sales";
import type { Application } from "./sections/orders";

const PER_COLUMN = 30;
const deviceOf = (c: Application) => [c.device_details?.brand, c.device_details?.model].filter(Boolean).join(" ") || "Phone";

// Kanban view of the orders the list filters return: one column per stage.
// Drag a card, or use its "Move to" menu, to change the stage; the change is saved with history.
export function PipelineBoard({ cards, onOpen, onChanged }: { cards: Application[]; onOpen: (id: number) => void; onChanged: () => void }) {
  const { notify } = useAdmin();
  const { all: configuredStatuses } = useStatuses();
  const statusNames = configuredStatuses.length ? configuredStatuses.map((s) => s.name) : [...STAGES];
  const [moved, setMoved] = useState<Record<number, string>>({});
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, setPending] = useState<{ card: Application; to: string } | null>(null);

  const columns = useMemo(() => {
    const names = [...new Set([...statusNames, ...cards.map((c) => moved[c.id] ?? c.request_status)])];
    const by = new Map<string, Application[]>(names.map((name) => [name, []]));
    for (const c of cards) {
      const stage = moved[c.id] ?? c.request_status;
      by.get(stage)?.push({ ...c, request_status: stage });
    }
    return names.map((name) => ({ name, cards: by.get(name) ?? [] }));
  }, [cards, moved, statusNames]);

  const save = async (card: Application, to: string, input: MoveInput = {}) => {
    const from = card.request_status;
    setMoved((m) => ({ ...m, [card.id]: to }));
    try {
      await patch(`/applications/${card.id}/status`, { status: to, ...input });
      notify(`${card.request_id} moved to ${to}.`);
      onChanged();
    } catch (x) {
      setMoved((m) => ({ ...m, [card.id]: from }));
      notify((x as Error).message, true);
    }
  };

  const move = (card: Application, to: string) => {
    if (card.request_status === to && !needsDetails(to)) return;
    if (needsDetails(to)) setPending({ card, to });
    else save(card, to);
  };

  const onDrop = (e: DragEvent, to: string) => {
    e.preventDefault();
    setOver(null);
    setDragId(null);
    const id = Number(e.dataTransfer.getData("text/plain"));
    const card = columns.flatMap((c) => c.cards).find((c) => c.id === id);
    if (card && card.request_status !== to) move(card, to);
  };

  return (
    <>
      <div className="-mx-1 overflow-x-auto pb-2">
        <div className="flex min-w-max gap-3 px-1">
          {columns.map((col) => (
            <section
              key={col.name}
              aria-label={`${col.name}, ${col.cards.length} orders`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(col.name);
              }}
              onDragLeave={() => setOver((o) => (o === col.name ? null : o))}
              onDrop={(e) => onDrop(e, col.name)}
              className={cn("flex w-64 shrink-0 flex-col rounded-card bg-canvas p-2 transition-colors", over === col.name && "bg-wine-50 ring-2 ring-wine-200")}
            >
              <header className="flex items-center justify-between px-1.5 pb-2 pt-1">
                <h3 className="truncate text-sm font-semibold text-ink">{col.name}</h3>
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-muted">{col.cards.length}</span>
              </header>

              <ul className="grid max-h-[32rem] min-h-24 content-start gap-2 overflow-y-auto">
                {col.cards.length === 0 && <li className="rounded-control border border-dashed border-line px-3 py-5 text-center text-xs text-muted">Drop an order here</li>}
                {col.cards.slice(0, PER_COLUMN).map((c) => (
                  <li
                    key={c.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", String(c.id));
                      e.dataTransfer.effectAllowed = "move";
                      setDragId(c.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOver(null);
                    }}
                    className={cn("cursor-grab rounded-control border border-line bg-surface p-3 shadow-card active:cursor-grabbing", dragId === c.id && "opacity-50")}
                  >
                    <button type="button" onClick={() => onOpen(c.id)} className="block w-full text-left hover:text-wine-600">
                      <span className="block truncate text-sm font-semibold">{deviceOf(c)}</span>
                      <span className="block truncate text-xs text-muted">
                        {c.full_name} · {c.request_id}
                      </span>
                    </button>
                    {(c.stage_reason || waitingFor(c)) && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {c.stage_reason && <span className="rounded-full bg-canvas px-2 py-0.5 text-[0.7rem] text-muted">{c.stage_reason}</span>}
                        <WaitingBadge label={waitingFor(c)} />
                      </div>
                    )}
                    {c.request_status === "Pickup booked" && c.pickup_at && (
                      <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-wine-600">
                        <CalendarClock className="size-3.5" aria-hidden /> {dateTime(c.pickup_at)}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">{money(c.final_price ?? c.quoted_price)}</span>
                      <ContactButtons compact mobile={c.mobile_number} name={c.full_name} requestId={c.request_id} device={deviceOf(c)} />
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      {c.assigned_name && (
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-wine-100 text-[0.65rem] font-bold text-wine-700" title={`Owner: ${c.assigned_name}`}>
                          {c.assigned_name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">Move {c.request_id} to</span>
                        <select
                          value={c.request_status}
                          onChange={(e) => move(c, e.target.value)}
                          className="w-full rounded-control border border-line bg-surface px-2 py-1 text-xs text-muted focus:border-wine-500 focus:outline-none"
                        >
                          {statusNames.map((s) => (
                            <option key={s} value={s}>
                              {s === c.request_status ? `Stage: ${s}` : `Move to ${s}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </li>
                ))}
                {col.cards.length > PER_COLUMN && <li className="px-2 py-2 text-center text-xs text-muted">+{col.cards.length - PER_COLUMN} more: switch to List to see all</li>}
              </ul>
            </section>
          ))}
        </div>
      </div>

      {pending && (
        <MoveDialog
          stage={pending.to}
          label={`${pending.card.request_id} · ${pending.card.full_name}`}
          onCancel={() => setPending(null)}
          onConfirm={(input) => {
            const p = pending;
            setPending(null);
            save(p.card, p.to, input);
          }}
        />
      )}
    </>
  );
}
