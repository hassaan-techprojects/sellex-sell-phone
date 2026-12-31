import { db } from "@/lib/db";
import { fail, ok, readBody, str } from "@/lib/http";
import { getSession } from "@/lib/session";
import { priceFor, validReport } from "@/lib/price";

// Final offer after the condition questions. Calculated on the server so the
// deduction chart never reaches the browser.
export async function POST(request: Request) {
  const { customerId } = await getSession();
  if (!customerId) return fail("Please sign in to see your best price.", 401);

  const body = await readBody(request);
  if (!validReport(body.report)) {
    return fail("Please refresh the page and complete the evaluation again.");
  }
  const brand = str(body.brand, 100);
  const model = str(body.model, 180);
  const storage = str(body.storage, 60);

  try {
    const p = (
      await db().query(
        `SELECT get_upto FROM device_model_prices
         WHERE lower(trim(brand))=lower(trim($1)) AND lower(trim(model))=lower(trim($2))
           AND lower(replace(storage,' ',''))=lower(replace($3,' ',''))
           AND is_active AND get_upto>0 LIMIT 1`,
        [brand, model, storage]
      )
    ).rows[0];
    if (!p) return fail(`No price is set for ${model} ${storage} yet.`, 404);
    return ok({ available: true, price: priceFor(p.get_upto, body.report).price });
  } catch (error) {
    console.error("Quote:", (error as Error).message);
    return fail("Something went wrong. Please try again.", 500);
  }
}
