import type { SessionOptions } from "iron-session";

// Encrypted cookie session. Holds the same fields the Express session did,
// so route logic ports over unchanged. No session table is needed.
// Kept apart from session.ts (which needs next/headers) so the staff API in
// pages/api can share the same cookie.
export type SessionData = {
  customerId?: number | null;
  adminUserId?: number | null;
  staffRole?: "ADMIN" | "ANALYST" | null;
};

export function sessionOptions(): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET must be set and at least 32 characters long.");
  }
  return {
    password,
    cookieName: "sellex_session",
    ttl: 7 * 24 * 60 * 60,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
  };
}
