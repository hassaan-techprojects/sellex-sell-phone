"use client";

import { Camera, Eye, EyeOff, MoreVertical, Pencil, Power, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "@/lib/cn";
import { useAdmin } from "../shell";
import { avatarPhoto, del, patch, post, put, useAdminData } from "../lib";
import { Btn, DataTable, ErrorNote, Input, Label, Loading, Panel } from "../ui";

type StaffUser = {
  id: number;
  full_name: string;
  email: string;
  mobile_number: string | null;
  photo: string | null;
  role: "ADMIN" | "ANALYST";
  is_active: boolean;
};

export function Settings() {
  const { refreshKey, notify, staff } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ analysts: StaffUser[] }>("/analysts", [refreshKey]);
  // null: form closed; "new": adding; a user: editing that user.
  const [editing, setEditing] = useState<StaffUser | "new" | null>(null);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      notify(done);
      reload();
    } catch (x) {
      notify((x as Error).message, true);
    }
  };

  return (
    <Panel
      eyebrow="Access management"
      title="Admin users"
      description="Staff accounts that can sign in to this admin. New accounts start as analysts."
      actions={
        <Btn tone="primary" onClick={() => setEditing("new")}>
          Add admin user
        </Btn>
      }
    >
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : (
        <DataTable headers={["Name", "Email", "Phone", "Role", "Status", "Action"]} empty="No admin users yet. Add the first one.">
          {(data?.analysts ?? []).map((u) => {
            const isSelf = u.id === staff.id;
            // The server only lets analysts other than yourself be disabled or removed.
            const canManage = u.role === "ANALYST" && !isSelf;
            return (
              <tr key={u.id}>
                <td>
                  <span className="flex items-center gap-3">
                    <Avatar name={u.full_name} photo={u.photo} />
                    <span className="font-medium text-ink">
                      {u.full_name}
                      {isSelf && <small className="ml-1.5 text-xs font-normal text-muted">(you)</small>}
                    </span>
                  </span>
                </td>
                <td>{u.email}</td>
                <td>{u.mobile_number || <span className="text-muted">Not added</span>}</td>
                <td>{u.role === "ADMIN" ? "Admin" : "Analyst"}</td>
                <td>
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      u.is_active ? "bg-success-soft text-success" : "bg-canvas text-muted",
                    )}
                  >
                    {u.is_active ? "Active" : "Disabled"}
                  </span>
                </td>
                <td>
                  <RowMenu
                    label={u.full_name}
                    items={[
                      { label: "Edit", icon: Pencil, onClick: () => setEditing(u) },
                      ...(canManage
                        ? [
                            {
                              label: u.is_active ? "Disable" : "Enable",
                              icon: Power,
                              onClick: () => {
                                if (!confirm(`${u.is_active ? "Disable" : "Enable"} ${u.full_name}? ${u.is_active ? "They won't be able to sign in until enabled again." : ""}`)) return;
                                run(() => patch(`/analysts/${u.id}`, { is_active: !u.is_active }), u.is_active ? "Admin user disabled." : "Admin user enabled.");
                              },
                            },
                            {
                              label: "Remove",
                              icon: Trash2,
                              danger: true,
                              onClick: () => {
                                if (!confirm(`Remove ${u.full_name}? They will no longer be able to sign in and will leave this list. Their past activity stays in the logs.`)) return;
                                run(() => del(`/analysts/${u.id}`), "Admin user removed.");
                              },
                            },
                          ]
                        : []),
                    ]}
                  />
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}

      {editing && (
        <StaffForm
          user={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            notify(msg);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function Avatar({ name, photo, size = "size-9" }: { name: string; photo: string | null; size?: string }) {
  return photo ? (
    // Photos are small data URLs stored with the account.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo} alt="" className={cn(size, "shrink-0 rounded-full object-cover")} />
  ) : (
    <span className={cn(size, "grid shrink-0 place-items-center rounded-full bg-wine-600 text-sm font-bold text-white")} aria-hidden>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

type MenuItem = { label: string; icon: typeof Pencil; onClick: () => void; danger?: boolean };

// Three-dot menu. Positioned on the page so the table's scroll area doesn't cut it off.
function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.type === "mousedown" && (menu.current?.contains(e.target as Node) || button.current?.contains(e.target as Node))) return;
      setPos(null);
      if (e instanceof KeyboardEvent) button.current?.focus();
    };
    menu.current?.querySelector("button")?.focus();
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        onClick={() => {
          const r = button.current!.getBoundingClientRect();
          setPos(pos ? null : { top: r.bottom + 6, right: window.innerWidth - r.right });
        }}
        className="grid size-9 place-items-center rounded-control text-muted hover:bg-canvas hover:text-ink"
      >
        <MoreVertical className="size-4" aria-hidden />
      </button>
      {pos && (
        <ul ref={menu} role="menu" style={{ top: pos.top, right: pos.right }} className="fixed z-50 grid min-w-40 gap-0.5 rounded-control border border-line bg-surface p-1 shadow-lift">
          {items.map(({ label: text, icon: Icon, onClick, danger }) => (
            <li key={text} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPos(null);
                  onClick();
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-[0.5rem] px-3 py-2 text-left text-sm font-medium",
                  danger ? "text-danger hover:bg-danger-soft" : "text-ink hover:bg-canvas",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function StaffForm({ user, onClose, onSaved }: { user: StaffUser | null; onClose: () => void; onSaved: (message: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState<string | null>(user?.photo ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const editing = Boolean(user);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    try {
      setPhoto(await avatarPhoto(file));
      setError("");
    } catch (x) {
      setError((x as Error).message);
    }
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body = {
      fullName: f.fullName,
      email: f.email,
      mobileNumber: f.mobileNumber,
      ...(f.password ? { password: f.password } : {}),
      photo,
    };
    setBusy(true);
    setError("");
    try {
      if (user) await put(`/analysts/${user.id}`, body);
      else await post("/analysts", body);
      onSaved(user ? "Admin user updated." : "Admin user added.");
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="staff-form-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-card bg-surface p-0 text-ink shadow-lift backdrop:bg-black/40"
    >
      <form onSubmit={submit} noValidate={false} className="grid gap-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="staff-form-title" className="font-display text-xl font-bold">
            {editing ? "Edit admin user" : "Add admin user"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-control text-muted hover:bg-canvas hover:text-ink">
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {/* Profile photo at the top. */}
        <div className="flex items-center gap-4">
          <label className="group relative cursor-pointer rounded-full focus-within:ring-4 focus-within:ring-wine-100">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="Profile photo preview" className="size-20 rounded-full object-cover" />
            ) : (
              <span className="grid size-20 place-items-center rounded-full border-2 border-dashed border-line bg-canvas text-muted group-hover:border-wine-300">
                <Camera className="size-6" aria-hidden />
              </span>
            )}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Profile photo" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
          <div className="text-sm">
            <p className="font-semibold">Profile photo</p>
            <p className="text-muted">Optional. JPG, PNG or WebP.</p>
            {photo && (
              <button type="button" onClick={() => setPhoto(null)} className="mt-1 font-semibold text-wine-600 hover:underline">
                Remove photo
              </button>
            )}
          </div>
        </div>

        <Label label="Full name">
          <Input name="fullName" required minLength={2} maxLength={150} defaultValue={user?.full_name} autoComplete="off" />
        </Label>
        <Label label="Email">
          <Input name="email" type="email" required defaultValue={user?.email} autoComplete="off" />
        </Label>
        <Label label="Phone number">
          <Input
            name="mobileNumber"
            type="tel"
            inputMode="numeric"
            required
            pattern="(\+?91)?[6-9][0-9]{9}"
            title="A 10-digit Indian mobile number"
            placeholder="98xxxxxxxx"
            defaultValue={user?.mobile_number?.replace(/^\+91/, "") ?? ""}
          />
        </Label>
        <Label label={editing ? "New temporary password (leave empty to keep)" : "Temporary password (8+ characters)"}>
          <div className="relative">
            <Input name="password" type={showPassword ? "text" : "password"} required={!editing} minLength={8} maxLength={72} autoComplete="new-password" className="pr-11" />
            <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute inset-y-0 right-2 grid w-9 place-items-center rounded-control text-muted hover:bg-canvas hover:text-ink">
              {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </Label>

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy}>
            {busy ? "Saving…" : editing ? "Save changes" : "Add admin user"}
          </Btn>
        </div>
      </form>
    </dialog>
  );
}
