import "server-only";
import crypto from "node:crypto";

// Customer ID: BL56 + 2 letters + 2 digits.
export function generateCustomerId(): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const first = letters[crypto.randomInt(26)];
  const second = letters[crypto.randomInt(26)];
  const numbers = String(crypto.randomInt(100)).padStart(2, "0");
  return `BL56${first}${second}${numbers}`;
}

// Normalize Indian phone numbers to +91XXXXXXXXXX.
export function normalizeMobile(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return String(value ?? "").replace(/[\s()-]/g, "");
}

export const VALID_MOBILE = /^\+91[6-9]\d{9}$/;
export const VALID_GMAIL = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;

export const CUSTOMER_COLUMNS =
  "id, customer_id, full_name, mobile_number, email, city, phone_verified, created_at";
