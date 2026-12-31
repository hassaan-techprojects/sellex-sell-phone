import { connection } from "next/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { getSession } from "@/lib/session";

export async function GET() {
  // Always answer per request; never prerender at build time.
  await connection();
  try {
    const { customerId } = await getSession();
    if (!customerId) return fail("Please sign in to view your sell requests.", 401);
    const result = await db().query(
      `SELECT request_id, device_details, evaluation_summary, quoted_price, final_price,
              request_status, pickup_at, created_at, updated_at
       FROM sell_requests WHERE customer_id = $1 ORDER BY created_at DESC`,
      [customerId]
    );
    return ok({ requests: result.rows });
  } catch (error) {
    console.error("Sell requests error:", (error as Error).message);
    return fail("Could not load your sell requests.", 500);
  }
}
