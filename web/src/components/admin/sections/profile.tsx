"use client";

import { Camera, Mail, Pencil, Phone, ShieldCheck } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { StaffAvatar } from "../header-tools";
import { useAdmin, type Staff } from "../shell";
import { avatarPhoto, put } from "../lib";
import { Btn, Input, Label, Panel } from "../ui";

// The signed-in staff member's own details. Role and password are managed elsewhere.
export function Profile() {
  const { staff, setStaff, notify } = useAdmin();
  const [editing, setEditing] = useState(false);

  return (
    <Panel
      title="My profile"
      actions={
        !editing && (
          <Btn onClick={() => setEditing(true)}>
            <Pencil className="size-4" aria-hidden /> Edit
          </Btn>
        )
      }
    >
      {editing ? (
        <ProfileForm
          staff={staff}
          onCancel={() => setEditing(false)}
          onSaved={(next) => {
            setStaff(next);
            setEditing(false);
            notify("Profile updated.");
          }}
        />
      ) : (
        <div className="mx-auto grid max-w-md justify-items-center gap-1 py-4 text-center">
          <StaffAvatar staff={staff} className="size-28 text-4xl" />
          <h2 className="mt-4 font-display text-2xl font-bold text-ink">{staff.full_name}</h2>
          <p className="text-sm font-semibold text-wine-600">{staff.role === "ADMIN" ? "Admin" : "Analyst"}</p>
          <dl className="mt-5 grid w-full gap-2 text-left">
            <Row icon={<Phone className="size-4" aria-hidden />} label="Phone number">
              {staff.mobile_number || <span className="text-muted">Not added yet</span>}
            </Row>
            <Row icon={<Mail className="size-4" aria-hidden />} label="Email">
              {staff.email}
            </Row>
            <Row icon={<ShieldCheck className="size-4" aria-hidden />} label="Role">
              {staff.role === "ADMIN" ? "Admin: full access" : "Analyst: access set in Permissions"}
            </Row>
          </dl>
        </div>
      )}
    </Panel>
  );
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-control border border-line px-4 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wine-50 text-wine-600">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs font-semibold text-muted">{label}</dt>
        <dd className="truncate text-sm text-ink">{children}</dd>
      </div>
    </div>
  );
}

function ProfileForm({ staff, onCancel, onSaved }: { staff: Staff; onCancel: () => void; onSaved: (staff: Staff) => void }) {
  const [photo, setPhoto] = useState<string | null>(staff.photo ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    setError("");
    try {
      const d = await put<{ staff: Staff }>("/me/profile", { fullName: f.fullName, email: f.email, mobileNumber: f.mobileNumber, photo });
      onSaved(d.staff);
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-md gap-4 py-2">
      <div className="flex flex-col items-center gap-2">
        <label className="group relative cursor-pointer rounded-full focus-within:ring-4 focus-within:ring-wine-100">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Profile photo preview" className="size-28 rounded-full object-cover" />
          ) : (
            <span className="grid size-28 place-items-center rounded-full border-2 border-dashed border-line bg-canvas text-muted group-hover:border-wine-300">
              <Camera className="size-7" aria-hidden />
            </span>
          )}
          <span className="absolute bottom-1 right-1 grid size-8 place-items-center rounded-full bg-wine-600 text-white shadow-card" aria-hidden>
            <Camera className="size-4" />
          </span>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Change profile photo" onChange={(e) => pickPhoto(e.target.files?.[0])} />
        </label>
        {photo && (
          <button type="button" onClick={() => setPhoto(null)} className="text-sm font-semibold text-wine-600 hover:underline">
            Remove photo
          </button>
        )}
      </div>

      <Label label="Full name">
        <Input name="fullName" required minLength={2} maxLength={150} defaultValue={staff.full_name} autoComplete="name" />
      </Label>
      <Label label="Email">
        <Input name="email" type="email" required defaultValue={staff.email} autoComplete="email" />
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
          defaultValue={staff.mobile_number?.replace(/^\+91/, "") ?? ""}
          autoComplete="tel-national"
        />
      </Label>

      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Btn onClick={onCancel}>Cancel</Btn>
        <Btn type="submit" tone="primary" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Btn>
      </div>
    </form>
  );
}
