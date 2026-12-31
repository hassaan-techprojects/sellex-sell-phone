"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Calls the staff API (/api/admin/*). Throws with the server's message.
export async function adminApi<T = Record<string, unknown>>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch("/api/admin" + path, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  let data: Record<string, unknown> = {};
  try {
    data = await response.json();
  } catch {
    // Non-JSON response: fall through to the status check.
  }
  if (!response.ok || data.success === false) {
    const error = new Error(typeof data.message === "string" ? data.message : "Request failed.") as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return data as T;
}

export const post = (path: string, body: unknown = {}) => adminApi(path, { method: "POST", body: JSON.stringify(body) });
export const patch = (path: string, body: unknown) => adminApi(path, { method: "PATCH", body: JSON.stringify(body) });
export const put = <T = Record<string, unknown>>(path: string, body: unknown) => adminApi<T>(path, { method: "PUT", body: JSON.stringify(body) });

export const money = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : "₹" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });

export const dateTime = (v: unknown) =>
  v ? new Date(String(v)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";

export const dateOnly = (v: unknown) =>
  v ? new Date(String(v)).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const text = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

// Loads a staff API path and reloads when `deps` change or reload() is called.
export function useAdminData<T>(path: string | null, deps: unknown[] = []) {
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Each request is identified by its key; "loading" means the latest key has no answer yet.
  const key = JSON.stringify([path, tick, ...deps]);
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string }>({ key: null, data: null, error: "" });

  useEffect(() => {
    if (!path) return;
    let live = true;
    adminApi<T>(path)
      .then((d) => live && setState({ key, data: d, error: "" }))
      .catch((e: Error) => live && setState((s) => ({ key, data: s.data, error: e.message })));
    return () => {
      live = false;
    };
  }, [key, path]);

  const current = state.key === key;
  return { data: state.data, error: current ? state.error : "", loading: Boolean(path) && !current, reload };
}

// Value that updates only after the user stops typing.
export function useDebounced<T>(value: T, ms = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

// Runs `fn` once per mount even under React's development double-render.
export function useOnce(fn: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    fn();
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// CSV with spreadsheet-formula protection, as the old admin did.
export function downloadCsv(filename: string, header: string[], rows: unknown[][]) {
  const cell = (v: unknown) =>
    '"' +
    String(v ?? "")
      .replace(/^([=+\-@])/, "'$1")
      .replace(/"/g, '""') +
    '"';
  const body = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  downloadBlob(new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8;" }), filename);
}

// Puts a device photo on a white square small enough for the database.
export async function whitePhoto(file: File) {
  const img = await createImageBitmap(file);
  for (const size of [600, 450, 320]) {
    const k = Math.min(1, size / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    canvas.width = canvas.height = size;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k);
    const data = canvas.toDataURL("image/jpeg", 0.8);
    if (data.length < 90000) return data;
  }
  throw new Error("This picture is too detailed. Choose a smaller one.");
}

export type Status = { id: number; name: string; is_active: boolean; is_system?: boolean };

// The order statuses staff can use (Disable / Enable controls which are active).
export function useStatuses(deps: unknown[] = []) {
  const { data, reload } = useAdminData<{ statuses: Status[] }>("/statuses", deps);
  const all = data?.statuses ?? [];
  return { all, active: all.filter((s) => s.is_active), reload };
}

// One colour per status, matching the old admin.
const STATUS_COLORS = [
  "#70283d", "#287b67", "#4268a5", "#b36a31", "#7655a6", "#a34c62", "#4d7880",
  "#8c6c30", "#6e7184", "#a24c36", "#596e43", "#26775c", "#9a3f53",
];
export const statusColor = (i: number) => STATUS_COLORS[i % STATUS_COLORS.length];

// Square profile photo: centre-cropped, 256px JPEG, small enough to store with the account.
export async function avatarPhoto(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose a JPG, PNG or WebP photo.");
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  for (const [size, quality] of [[256, 0.85], [200, 0.75], [160, 0.7]] as const) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    canvas.width = canvas.height = size;
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length < 150000) return data;
  }
  throw new Error("This photo is too large. Choose a smaller one.");
}

export const del = (path: string) => adminApi(path, { method: "DELETE" });
