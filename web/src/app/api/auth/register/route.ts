import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { fail, ok, readBody } from "@/lib/http";
import { getSession } from "@/lib/session";
import { generateCustomerId, normalizeMobile, VALID_GMAIL, VALID_MOBILE } from "@/lib/customer";

type PgError = Error & { code?: string; constraint?: string };

export async function POST(request: Request) {
  try {
    const { fullName, mobileNumber, email, password, confirmPassword, city } = await readBody(request);

    if (!fullName || !mobileNumber || !email || !password || !confirmPassword) {
      return fail("Please fill in all required fields.");
    }

    const name = String(fullName).trim();
    const gmail = String(email).trim().toLowerCase();
    const mobile = normalizeMobile(mobileNumber);
    const customerCity = String(city || "").trim().slice(0, 80) || null;

    if (name.length < 2 || name.length > 150) return fail("Please enter a valid full name.");
    if (!VALID_GMAIL.test(gmail)) return fail("Please enter a valid Gmail address.");
    if (!VALID_MOBILE.test(mobile)) return fail("Enter a valid Indian mobile number.");
    if (typeof password !== "string" || password.length < 8 || password.length > 72) {
      return fail("Password must contain 8 to 72 characters.");
    }
    if (password !== confirmPassword) return fail("Passwords do not match.");

    const taken = "This phone number is already registered. Please sign in instead.";

    // Gmail duplicates are allowed. Phone numbers must be unique.
    const existing = await db().query("SELECT id FROM customers WHERE mobile_number = $1 LIMIT 1", [mobile]);
    if (existing.rows.length > 0) return fail(taken, 409);

    const passwordHash = await bcrypt.hash(password, 12);

    let customer: Record<string, unknown> | undefined;
    for (let attempt = 0; attempt < 10 && !customer; attempt++) {
      try {
        const result = await db().query(
          `INSERT INTO customers (customer_id, full_name, mobile_number, email, password_hash, city)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, customer_id, full_name, mobile_number, email, city`,
          [generateCustomerId(), name, mobile, gmail, passwordHash, customerCity]
        );
        customer = result.rows[0];
      } catch (error) {
        const e = error as PgError;
        if (e.code === "23505" && e.constraint === "customers_mobile_unique") return fail(taken, 409);
        if (e.code === "23505" && e.constraint?.includes("customer_id")) continue;
        throw error;
      }
    }

    if (!customer) return fail("Could not generate a customer ID. Please try again.", 500);

    const session = await getSession();
    session.customerId = customer.id as number;
    session.adminUserId = null;
    session.staffRole = null;
    await session.save();

    return ok({ message: "Your SellEx account has been created successfully.", customer }, 201);
  } catch (error) {
    console.error("Registration error:", (error as Error).message);
    return fail("Registration failed. Please try again.", 500);
  }
}
