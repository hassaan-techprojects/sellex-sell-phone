import { connection } from "next/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { getSession } from "@/lib/session";
import { CUSTOMER_COLUMNS } from "@/lib/customer";

export async function GET() {
  // Always answer per request; never prerender at build time.
  await connection();
  try {
    const { customerId } = await getSession();
    if (!customerId) return fail("You are not signed in.", 401);
    const result = await db().query(`SELECT ${CUSTOMER_COLUMNS} FROM customers WHERE id = $1`, [customerId]);
    if (!result.rows.length) return fail("Customer account not found.", 401);
    return ok({ customer: result.rows[0] });
  } catch (error) {
    console.error("Profile error:", (error as Error).message);
    return fail("Could not load your account.", 500);
  }
}
