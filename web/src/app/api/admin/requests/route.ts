import crypto from "node:crypto";
import { db } from "@/lib/db";
import { fail, ok, readBody, str } from "@/lib/http";
import { priceFor, validReport } from "@/lib/price";
import { getSession } from "@/lib/session";

// Save the completed customer evaluation without requiring phone photos.
export async function POST(request: Request) {
  const session = await getSession();
  if (!session.customerId || session.adminUserId) return fail("Please sign in with a customer account.", 401);

  const body = await readBody(request);
  const details = body.deviceDetails && typeof body.deviceDetails === "object" ? body.deviceDetails as Record<string, unknown> : {};
  const evaluation = body.evaluationSummary && typeof body.evaluationSummary === "object" ? body.evaluationSummary as Record<string, unknown> : {};
  const brand = str(details.brand, 100);
  const model = str(details.model, 180);
  const storage = str(details.storage, 60);
  if (!brand || !model || !storage || !Array.isArray(evaluation.overallAnswers) || !evaluation.physicalAnswers) {
    return fail("Evaluation details are incomplete. Please review and submit again.");
  }
  if (!validReport(evaluation.report)) return fail("Please refresh the page and complete the evaluation again.");

  try {
    const variant = await db().query(
      `SELECT p.get_upto
       FROM device_catalog_brands b
       JOIN device_catalog_models m ON m.brand_id=b.id AND m.is_active=true AND m.is_published=true
       JOIN device_catalog_storages s ON s.model_id=m.id AND s.is_active=true
       JOIN device_model_prices p ON p.brand=b.name AND p.model=m.name AND p.storage=s.storage_label AND p.is_active=true AND p.get_upto>0
       WHERE lower(b.name)=lower($1) AND lower(m.name)=lower($2) AND lower(replace(s.storage_label,' ',''))=lower(replace($3,' ',''))
         AND b.is_active=true
       LIMIT 1`,
      [brand, model, storage]
    );
    if (!variant.rows[0]) return fail("This phone variant is not currently available. Please choose a published model and storage option with an approved price.", 404);

    const pricing = priceFor(variant.rows[0].get_upto, evaluation.report as unknown[][]);
    evaluation.pricing = pricing;
    const requestId = "SX" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString("hex").toUpperCase();
    const deviceDetails = {
      brand,
      model,
      storage,
      area: str(details.area, 120),
      pincode: str(details.pincode, 12),
      city: str(details.city, 80),
    };

    const client = await db().connect();
    try {
      await client.query("BEGIN");
      const saved = await client.query(
        `INSERT INTO sell_requests(request_id,customer_id,device_details,evaluation_summary,request_status,front_photo_key,back_photo_key,quoted_price)
         VALUES($1,$2,$3::jsonb,$4::jsonb,'New',NULL,NULL,$5)
         RETURNING id,request_id,created_at,request_status,quoted_price`,
        [requestId, session.customerId, JSON.stringify(deviceDetails), JSON.stringify(evaluation), pricing.price]
      );
      await client.query(
        "INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,NULL,'New','Customer submitted the sell request')",
        [saved.rows[0].id]
      );
      await client.query("COMMIT");
      return ok({
        message: "Your sell request and best price have been submitted.",
        request: { ...saved.rows[0], get_upto: pricing.upto },
      }, 201);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    const e = error as Error & { code?: string };
    console.error("Sell request submission failed:", { name: e.name, code: e.code, message: e.message });
    return fail("Could not submit your sell request. Please try again.", 500);
  }
}
