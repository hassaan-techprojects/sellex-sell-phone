import { db } from "@/lib/db";
import { fail, ok, readBody } from "@/lib/http";
import { getSession } from "@/lib/session";
import { CUSTOMER_COLUMNS } from "@/lib/customer";

export async function POST(request: Request) {
  try {
    const { customerId } = await getSession();
    if (!customerId) return fail("Please sign in to update your city.", 401);
    const city = String((await readBody(request)).city || "").trim();
    if (city.length < 2 || city.length > 80) {
      return fail("Please enter a city name between 2 and 80 characters.");
    }
    const result = await db().query(
      `UPDATE customers SET city = $1 WHERE id = $2 RETURNING ${CUSTOMER_COLUMNS}`,
      [city, customerId]
    );
    if (!result.rows.length) return fail("Customer account not found.", 404);
    return ok({ message: "Your city has been updated successfully.", customer: result.rows[0] });
  } catch (error) {
    console.error("Update customer city error:", (error as Error).message);
    return fail("Could not update your city. Please try again.", 500);
  }
}
