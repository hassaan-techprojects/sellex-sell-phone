import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { fail, ok, readBody } from "@/lib/http";
import { getSession } from "@/lib/session";
import { normalizeMobile, VALID_MOBILE } from "@/lib/customer";

// Gmail OR phone number + password. Staff accounts are checked first;
// the role is read only from the database.
export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const identifier = String(body.identifier || body.email || body.mobileNumber || body.phone || "").trim();
    const password = body.password;

    if (!identifier || typeof password !== "string" || !password) {
      return fail("Please enter your Gmail or phone number and password.");
    }

    if (identifier.includes("@")) {
      let staffRows: { id: number; full_name: string; email: string; password_hash: string; role: "ADMIN" | "ANALYST" }[] = [];
      try {
        staffRows = (
          await db().query(
            "SELECT id, full_name, email, password_hash, role FROM admin_users WHERE LOWER(email)=$1 AND is_active=true LIMIT 1",
            [identifier.toLowerCase()]
          )
        ).rows;
      } catch (error) {
        // Keep customer login working if the CRM tables don't exist yet.
        if ((error as { code?: string }).code !== "42P01") throw error;
      }
      const staff = staffRows[0];
      if (staff) {
        if (!(await bcrypt.compare(password, staff.password_hash))) {
          return fail("Invalid Gmail or password.", 401);
        }
        const session = await getSession();
        session.adminUserId = staff.id;
        session.staffRole = staff.role;
        session.customerId = null;
        await session.save();
        return ok({
          role: staff.role,
          message: "Signed in successfully.",
          staff: { id: staff.id, full_name: staff.full_name, email: staff.email, role: staff.role },
        });
      }
    }

    let rows: Record<string, unknown>[];
    if (identifier.includes("@")) {
      rows = (
        await db().query(
          `SELECT id, customer_id, full_name, mobile_number, email, password_hash
           FROM customers WHERE LOWER(email) = $1 ORDER BY id`,
          [identifier.toLowerCase()]
        )
      ).rows;
    } else {
      const mobile = normalizeMobile(identifier);
      if (!VALID_MOBILE.test(mobile)) return fail("Enter a valid Gmail address or Indian phone number.");
      rows = (
        await db().query(
          `SELECT id, customer_id, full_name, mobile_number, email, password_hash
           FROM customers WHERE mobile_number = $1`,
          [mobile]
        )
      ).rows;
    }

    // A Gmail address can be shared by several accounts: use the one whose password matches.
    let customer: Record<string, unknown> | null = null;
    for (const account of rows) {
      if (await bcrypt.compare(password, String(account.password_hash))) {
        customer = account;
        break;
      }
    }
    if (!customer) return fail("Invalid Gmail/phone number or password.", 401);

    const session = await getSession();
    session.customerId = customer.id as number;
    session.adminUserId = null;
    session.staffRole = null;
    await session.save();

    delete customer.password_hash;
    return ok({ role: "CUSTOMER", message: "Signed in successfully.", customer });
  } catch (error) {
    console.error("Login error:", (error as Error).message);
    return fail("Sign in failed. Please try again.", 500);
  }
}
