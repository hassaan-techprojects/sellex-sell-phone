"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { cn } from "@/lib/cn";
import { useAdmin } from "../shell";
import { patch, post, useAdminData, whitePhoto } from "../lib";
import { Btn, Empty, ErrorNote, FormGrid, Input, Label, Loading, Panel, Select, Textarea } from "../ui";

type Row = {
  brand_id: number;
  brand: string;
  brand_image?: string;
  brand_active: boolean;
  model_id: number | null;
  model: string;
  model_image?: string;
  series?: string;
  model_active: boolean;
  model_published: boolean;
  model_source?: string;
  storage_id: number | null;
  storage: string;
  storage_active: boolean;
  get_upto: number | string | null;
  price_updated_at?: string;
};

type Variant = { brand: string; model: string; storage: string };
const variantKey = (v: Variant) => `${v.brand}|${v.model}|${v.storage}`;

export function Catalogue() {
  const { refreshKey, notify, isAdmin } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ items: Row[] }>("/catalogue", [refreshKey]);
  const items = useMemo(() => data?.items ?? [], [data]);
  const [picked, setPicked] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkPrice, setBulkPrice] = useState("");
  const [bulkNote, setBulkNote] = useState("");

  const brands = useMemo(() => {
    const map = new Map<string, { name: string; image?: string; active: boolean; id: number; models: Set<number> }>();
    items.forEach((x) => {
      const b = map.get(x.brand) ?? { name: x.brand, image: x.brand_image, active: x.brand_active, id: x.brand_id, models: new Set<number>() };
      if (x.model_id) b.models.add(x.model_id);
      map.set(x.brand, b);
    });
    return [...map.values()];
  }, [items]);
  const brand = picked || brands[0]?.name || "";
  const brandInfo = brands.find((b) => b.name === brand);
  const models = useMemo(() => [...new Map(items.filter((x) => x.brand === brand && x.model_id).map((x) => [x.model_id, x])).values()], [items, brand]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      notify(done);
      reload();
    } catch (x) {
      notify((x as Error).message, true);
    }
  };

  const toggle = (type: "brand" | "model" | "storage", id: number | null, isActive: boolean) =>
    run(() => patch("/catalogue/visibility", { type, id, isActive: !isActive }), "Catalogue visibility updated.");

  const variantsOf = (modelId: number | null) => items.filter((x) => x.model_id === modelId && x.storage_id);

  const saveBulk = () => {
    const price = Number(bulkPrice);
    if (!selected.size) return notify("Select at least one storage variant.", true);
    if (!bulkPrice || !Number.isFinite(price) || price < 0) return notify("Enter a valid bulk price.", true);
    const list = [...selected].map((k) => {
      const [b, m, s] = k.split("|");
      return { brand: b, model: m, storage: s, getUpto: price };
    });
    run(async () => {
      await post("/catalogue/prices/bulk", { items: list, note: bulkNote });
      setSelected(new Set());
      setBulkPrice("");
    }, `${list.length} storage prices saved.`);
  };

  const setMany = (keys: string[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
      return next;
    });

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;

  return (
    <>
      <Panel
        eyebrow="Catalogue and Get Upto pricing"
        title="Phone Brands"
        description="Every brand, model and storage option customers can choose, with its Get Upto price. Phones without a price show “price not set” to customers."
      >
        <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
          <ul className="grid content-start gap-1.5" aria-label="Brands">
            {brands.map((b) => (
              <li key={b.name}>
                <button
                  type="button"
                  onClick={() => {
                    setPicked(b.name);
                    setSelected(new Set());
                  }}
                  aria-pressed={b.name === brand}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-control border px-3 py-2 text-left",
                    b.name === brand ? "border-wine-600 bg-wine-50" : "border-line hover:bg-canvas",
                  )}
                >
                  {b.image ? (
                    // Brand logo paths come from the database.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.image} alt="" loading="lazy" decoding="async" className="size-8 object-contain" />
                  ) : (
                    <span className="size-8" />
                  )}
                  <span className="min-w-0">
                    <strong className="block text-sm text-ink">{b.name}</strong>
                    <small className="text-xs text-muted">
                      {b.models.size} models · {b.active ? "Active" : "Disabled"}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="grid content-start gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-ink">{brand}</h3>
                <p className="text-sm text-muted">{models.length} catalogue models recorded</p>
              </div>
              {brandInfo && <Btn onClick={() => toggle("brand", brandInfo.id, brandInfo.active)}>{brandInfo.active ? "Disable brand" : "Enable brand"}</Btn>}
            </div>

            {models.length ? (
              models.map((m) => (
                <ModelCard
                  key={m.model_id}
                  model={m}
                  variants={variantsOf(m.model_id)}
                  selected={selected}
                  isAdmin={isAdmin}
                  onSelect={setMany}
                  onToggle={toggle}
                  run={run}
                />
              ))
            ) : (
              <Empty>No models are recorded for this brand yet. Add a verified model below.</Empty>
            )}
          </div>
        </div>
      </Panel>

      <Panel eyebrow="Bulk price update" title="Set one price for many storage options" description="Tick storage options in the models above (or select the whole brand), enter one Get Upto price and save.">
        <div className="mb-3 flex flex-wrap gap-2">
          <Btn onClick={() => setMany(items.filter((x) => x.brand === brand && x.storage_id).map(variantKey), true)}>Select all storage in {brand}</Btn>
          <Btn onClick={() => setSelected(new Set())}>Clear selection</Btn>
          <span className="self-center text-sm text-muted">{selected.size} selected</span>
        </div>
        <div className="grid gap-2 md:grid-cols-[1fr_2fr_auto]">
          <Input type="number" min="0" step="1" value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} placeholder="Get Upto (₹)" aria-label="Bulk Get Upto price" />
          <Input value={bulkNote} onChange={(e) => setBulkNote(e.target.value)} placeholder="Reason for price change (optional)" aria-label="Reason" />
          <Btn tone="primary" onClick={saveBulk}>
            Save selected prices
          </Btn>
        </div>
      </Panel>

      {isAdmin && <AddModels brands={brands.map((b) => b.name)} brand={brand} onDone={reload} />}
    </>
  );
}

function ModelCard({
  model: m,
  variants,
  selected,
  isAdmin,
  onSelect,
  onToggle,
  run,
}: {
  model: Row;
  variants: Row[];
  selected: Set<string>;
  isAdmin: boolean;
  onSelect: (keys: string[], on: boolean) => void;
  onToggle: (type: "brand" | "model" | "storage", id: number | null, isActive: boolean) => void;
  run: (fn: () => Promise<unknown>, done: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const keys = variants.map(variantKey);
  const allOn = keys.length > 0 && keys.every((k) => selected.has(k));
  const priced = variants.filter((v) => v.get_upto !== null).length;

  const addStorage = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    run(async () => {
      await post("/variants", { brand: m.brand, name: m.model, ...f });
      form.reset();
    }, "Storage added.");
  };

  const savePhoto = async () => {
    if (!pendingPhoto || !m.model_id || savingPhoto) return;
    setSavingPhoto(true);
    try {
      await run(async () => {
        await post("/model-photo", { modelId: m.model_id, data: await whitePhoto(pendingPhoto) });
        setPendingPhoto(null);
        setImgOk(true);
      }, "Model photo saved.");
    } catch (x) {
      notify((x as Error).message, true);
    } finally {
      setSavingPhoto(false);
    }
  };

  return (
    <article className="rounded-control border border-line">
      <div className="flex flex-wrap items-center gap-3 p-3">
        {imgOk ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.model_image || `/api/admin/model-photo/${m.model_id}`} alt={m.model} loading="lazy" decoding="async" className="size-14 rounded-control bg-canvas object-contain" onError={() => setImgOk(false)} />
        ) : (
          <span className="grid size-14 place-items-center rounded-control bg-canvas text-xs text-muted">No photo</span>
        )}
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-ink">{m.model}</h4>
          <small className="text-xs text-muted">
            {[m.series, m.model_source || "SellEx catalogue"].filter(Boolean).join(" · ")} · {priced}/{variants.length} priced · {m.model_active ? "Active" : "Disabled"} ·{" "}
            {m.model_published ? "Published" : "Unpublished"}
          </small>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-wine-600" checked={allOn} onChange={(e) => onSelect(keys, e.target.checked)} disabled={!keys.length} />
          Select all storage
        </label>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? `Hide ${m.model} details` : `Show ${m.model} details`}
          className="grid size-9 place-items-center rounded-control border border-line hover:bg-canvas"
        >
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>

      {open && (
        <div className="grid gap-3 border-t border-line p-3">
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => run(() => patch("/catalogue/publish", { modelId: m.model_id, isPublished: !m.model_published }), m.model_published ? "Model unpublished." : "Model published for customer selection.")}>
              {m.model_published ? "Unpublish" : "Publish"}
            </Btn>
            <Btn onClick={() => onToggle("model", m.model_id, m.model_active)}>{m.model_active ? "Disable model" : "Enable model"}</Btn>
            {isAdmin && (
              <>
                <label className="inline-flex min-h-9 cursor-pointer items-center rounded-control border border-line px-3.5 text-sm font-semibold hover:bg-wine-50">
                  {pendingPhoto ? "Change selected photo" : "Add photo"}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => setPendingPhoto(e.target.files?.[0] ?? null)} />
                </label>
                {pendingPhoto && (
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="max-w-40 truncate">{pendingPhoto.name}</span>
                    <Btn tone="primary" disabled={savingPhoto} onClick={savePhoto}>
                      {savingPhoto ? "Saving…" : "Save image"}
                    </Btn>
                    <Btn disabled={savingPhoto} onClick={() => setPendingPhoto(null)}>Cancel</Btn>
                  </span>
                )}
              </>
            )}
          </div>

          {variants.length ? (
            <ul className="grid gap-2">
              {variants.map((v) => (
                <PriceRow key={`${v.storage_id}-${v.get_upto}`} v={v} checked={selected.has(variantKey(v))} onCheck={(on) => onSelect([variantKey(v)], on)} onToggle={onToggle} run={run} />
              ))}
            </ul>
          ) : (
            <Empty>No storage options are recorded for this model yet. Add one below before setting a price.</Empty>
          )}

          {isAdmin && (
            <form onSubmit={addStorage} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input name="storages" placeholder="New storage, e.g. 256GB" required aria-label="New storage" />
              <Input name="price" type="number" min="1" placeholder="Get upto ₹" required aria-label="Get upto price for the new storage" />
              <Btn type="submit" tone="primary">
                Add storage
              </Btn>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

function PriceRow({
  v,
  checked,
  onCheck,
  onToggle,
  run,
}: {
  v: Row;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onToggle: (type: "brand" | "model" | "storage", id: number | null, isActive: boolean) => void;
  run: (fn: () => Promise<unknown>, done: string) => void;
}) {
  const [price, setPrice] = useState(v.get_upto === null ? "" : String(Number(v.get_upto)));
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-control bg-canvas px-3 py-2">
      <label className="flex min-w-24 items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4 accent-wine-600" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
        {v.storage}
      </label>
      <Input type="number" min="0" step="1" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Get Upto ₹" className="w-36" aria-label={`Get Upto price for ${v.storage}`} />
      <Btn
        tone="primary"
        onClick={() =>
          run(() => post("/catalogue/prices/bulk", { items: [{ brand: v.brand, model: v.model, storage: v.storage, getUpto: price }], note: "Individual price update" }), "Price saved.")
        }
      >
        Save
      </Btn>
      <Btn onClick={() => onToggle("storage", v.storage_id, v.storage_active)}>{v.storage_active ? "Disable" : "Enable"}</Btn>
      <small className={cn("text-xs", v.get_upto === null ? "font-semibold text-warning" : "text-muted")}>
        {v.get_upto === null ? "Not priced" : `Updated ${v.price_updated_at ? new Date(v.price_updated_at).toLocaleDateString("en-IN") : ""}`}
      </small>
    </li>
  );
}

function AddModels({ brands, brand, onDone }: { brands: string[]; brand: string; onDone: () => void }) {
  const { notify } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState("");

  const addOne = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const photo = f.get("photo");
    setBusy(true);
    try {
      if (!(photo instanceof File) || !photo.size) throw new Error("Choose a picture of the model.");
      await post("/model-add", {
        brand: f.get("brand"),
        name: f.get("name"),
        storage: f.get("storage"),
        price: f.get("price"),
        data: await whitePhoto(photo),
      });
      form.reset();
      notify("Model added and published.");
      onDone();
    } catch (x) {
      notify((x as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const addMany = async () => {
    const failed: string[] = [];
    setBusy(true);
    for (const line of lines.split("\n").filter((l) => l.trim())) {
      const [name, storages, price] = line.split("|").map((v) => (v || "").trim());
      try {
        await post("/variants", { brand, name, storages, price });
      } catch {
        failed.push(line);
      }
    }
    setBusy(false);
    setLines(failed.join("\n"));
    notify(failed.length ? `${failed.length} lines were not added. They are left in the box.` : "All models added.", failed.length > 0);
    onDone();
  };

  return (
    <Panel eyebrow="Add to the catalogue" title="Add a model">
      <FormGrid onSubmit={addOne} className="lg:grid-cols-6">
        <Label label="Brand">
          <Select name="brand" defaultValue={brand} key={brand}>
            {brands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Select>
        </Label>
        <Label label="Model name">
          <Input name="name" required />
        </Label>
        <Label label="Storage">
          <Input name="storage" placeholder="128GB" required />
        </Label>
        <Label label="Get upto price (₹)">
          <Input name="price" type="number" min="1" required />
        </Label>
        <Label label="Picture">
          <Input name="photo" type="file" accept="image/*" required className="py-1.5" />
        </Label>
        <Btn type="submit" tone="primary" disabled={busy}>
          Add model
        </Btn>
      </FormGrid>

      <details className="mt-5 rounded-control border border-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">Add many models to {brand} at once</summary>
        <p className="mt-2 text-sm text-muted">One model per line: name | storages | get upto. For example: Pixel 9 | 128GB,256GB | 30000</p>
        <Textarea rows={6} value={lines} onChange={(e) => setLines(e.target.value)} placeholder="Pixel 9 | 128GB,256GB | 30000" className="mt-2" aria-label="Models to add" />
        <Btn tone="primary" className="mt-2" disabled={busy || !lines.trim()} onClick={addMany}>
          Add all
        </Btn>
      </details>
    </Panel>
  );
}
