import crypto from "node:crypto";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { priceFor, validReport } from "@/lib/price";
import { getSession } from "@/lib/session";
import { deleteObject, extensionFor, MAX_FILE, putObject, storageConfigured, validUpload } from "@/lib/storage";

// Submit a completed evaluation with the front and back phone photos.
// Ported from server/routes/admin.js; the price is always recalculated here.
export async function POST(request: Request) {
  const session = await getSession();
  if (!session.customerId || session.adminUserId) return fail("Please sign in with a customer account.", 401);
  const customerId = session.customerId;

  // Reject oversized bodies before parsing: two 1 MB files plus form fields.
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 2 * MAX_FILE + 512 * 1024) return fail("Each photo must be 1 MB or smaller.", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Upload failed. Please choose your photos again.");
  }

  const front = form.get("frontPhoto");
  const back = form.get("backPhoto");
  if (!(front instanceof File) || !(back instanceof File)) {
    return fail("Please upload both the front and back phone photos.");
  }
  if (front.size > MAX_FILE || back.size > MAX_FILE) return fail("Each photo must be 1 MB or smaller.");

  const frontBuf = Buffer.from(await front.arrayBuffer());
  const backBuf = Buffer.from(await back.arrayBuffer());
  if (!validUpload(front.type, frontBuf) || !validUpload(back.type, backBuf)) {
    return fail("Each upload must be a valid image or PDF file.");
  }
  if (!storageConfigured()) return fail("Phone photo storage is not configured for this deployment yet.", 503);

  let details: Record<string, unknown>;
  let evaluation: Record<string, unknown>;
  try {
    details = JSON.parse(String(form.get("deviceDetails") || "{}"));
    evaluation = JSON.parse(String(form.get("evaluationSummary") || "{}"));
  } catch {
    return fail("Evaluation details are incomplete. Please review and submit again.");
  }
  if (!details.model || !details.storage || !Array.isArray(evaluation.overallAnswers) || !evaluation.physicalAnswers) {
    return fail("Evaluation details are incomplete. Please review and submit again.");
  }
  if (!validReport(evaluation.report)) return fail("Please refresh the page and complete the evaluation again.");

  const requestId = "SX" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString("hex").toUpperCase();
  const prefix = `sell-requests/${customerId}/${requestId}`;
  const keys: string[] = [];
  let stage: "validation" | "photo_storage" | "database_save" = "validation";

  try {
    const variant = await db().query(
      `SELECT p.get_upto
       FROM device_catalog_brands b
       JOIN device_catalog_models m ON m.brand_id=b.id AND m.is_active=true AND m.is_published=true
       JOIN device_catalog_storages s ON s.model_id=m.id AND s.is_active=true
       JOIN device_model_prices p ON p.brand=b.name AND p.model=m.name AND p.storage=s.storage_label AND p.is_active=true AND p.get_upto>0
       WHERE b.name=$1 AND m.name=$2 AND s.storage_label=$3 AND b.is_active=true
       LIMIT 1`,
      [String(details.brand || ""), String(details.model || ""), String(details.storage || "")]
    );
    if (!variant.rows[0]) {
      return fail(
        "This phone variant is not currently available. Please choose a published model and storage option with an approved price."
      );
    }

    const pricing = priceFor(variant.rows[0].get_upto, evaluation.report as unknown[][]);
    evaluation.pricing = pricing;
    if (Math.round(Number(form.get("quotedPrice"))) !== Math.round(pricing.price)) {
      return fail("The displayed price has changed. Please refresh the price and confirm your request again.", 409);
    }

    stage = "photo_storage";
    for (const [side, file, buf] of [["front", front, frontBuf], ["back", back, backBuf]] as const) {
      const key = `${prefix}/${side}-${crypto.randomUUID()}.${extensionFor(file.type)}`;
      await putObject(key, buf, file.type, { requestid: requestId, side });
      keys.push(key);
    }

    stage = "database_save";
    const client = await db().connect();
    try {
      await client.query("BEGIN");
      const saved = await client.query(
        `INSERT INTO sell_requests(request_id,customer_id,device_details,evaluation_summary,request_status,front_photo_key,back_photo_key,quoted_price)
         VALUES($1,$2,$3::jsonb,$4::jsonb,'New',$5,$6,$7)
         RETURNING id,request_id,created_at,request_status`,
        [requestId, customerId, JSON.stringify(details), JSON.stringify(evaluation), keys[0], keys[1], pricing.price]
      );
      await client.query(
        "INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,NULL,'New','Customer submitted the sell request')",
        [saved.rows[0].id]
      );
      await client.query("COMMIT");
      return ok({ message: "Your sell request has been submitted.", request: saved.rows[0] }, 201);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  } catch (error) {
    for (const key of keys) await deleteObject(key).catch(() => {});
    const e = error as Error & { code?: string };
    console.error("Sell request submission failed:", { stage, name: e.name, code: e.code, message: e.message });
    const message =
      stage === "photo_storage"
        ? "We couldn't upload your phone photos to secure storage. Please try again."
        : stage === "database_save"
          ? "Your photos uploaded, but we couldn't save your application. Please try again."
          : "Could not submit your request. Please try again.";
    return fail(message, 500);
  }
}
