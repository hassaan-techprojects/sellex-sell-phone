import { connection } from "next/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { getSession } from "@/lib/session";
import { CUSTOMER_COLUMNS } from "@/lib/customer";

// Unprotected probe for public pages: returns 200 when signed out, so the
// header can quietly keep its Login / Sign up link.
export async function GET() {
  // Always answer per request; never prerender at build time.
  await connection();
  try {
    const { customerId } = await getSession();
    if (!customerId) return ok({ authenticated: false, customer: null });
    const result = await db().query(`SELECT ${CUSTOMER_COLUMNS} FROM customers WHERE id = $1`, [customerId]);
    if (!result.rows.length) return ok({ authenticated: false, customer: null });
    return ok({ authenticated: true, customer: result.rows[0] });
  } catch (error) {
    console.error("Session status error:", (error as Error).message);
    return fail("Could not check your session.", 500);
  }
}
