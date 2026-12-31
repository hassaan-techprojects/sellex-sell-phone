import type { NextRequest } from "next/server";
import { after } from "next/server";
import { db } from "@/lib/db";
import { fail, ok, str } from "@/lib/http";
import { getSession } from "@/lib/session";

// "Get Upto" price for a published brand + model + storage.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const brand = str(q.get("brand"), 100);
  const model = str(q.get("model"), 180);
  const storage = str(q.get("storage"), 60);
  if (!brand || !model || !storage) return fail("Brand, model and storage are required.");

  // A signed-in customer viewing a price becomes a sell lead for staff to follow up.
  const { customerId, adminUserId } = await getSession();
  if (customerId && !adminUserId) {
    after(() =>
      db()
        .query(
          `INSERT INTO sell_leads(customer_id,brand,model,storage,amount)
           VALUES($1,$2::text,$3::text,$4::text,(SELECT get_upto FROM device_model_prices WHERE brand=$2::text AND model=$3::text AND storage=$4::text LIMIT 1))
           ON CONFLICT(customer_id,brand,model,storage) DO UPDATE SET views=sell_leads.views+1,amount=EXCLUDED.amount,created_at=now()`,
          [customerId, brand, model, storage]
        )
        .catch((e: Error) => console.error("Lead capture:", e.message))
    );
  }

  try {
    const r = await db().query(
      `SELECT p.get_upto, p.updated_at FROM device_model_prices p
       JOIN device_catalog_brands b ON b.name=p.brand AND b.is_active=true
       JOIN device_catalog_models m ON m.brand_id=b.id AND m.name=p.model AND m.is_active=true AND m.is_published=true
       JOIN device_catalog_storages s ON s.model_id=m.id AND s.storage_label=p.storage AND s.is_active=true
       WHERE p.brand=$1 AND p.model=$2 AND p.storage=$3 AND p.is_active=true AND p.get_upto>0`,
      [brand, model, storage]
    );
    if (!r.rows[0]) return ok({ price: null, available: false });
    return ok({ price: r.rows[0].get_upto, updatedAt: r.rows[0].updated_at, available: true });
  } catch (error) {
    console.error("Public price:", (error as Error).message);
    return fail("Something went wrong. Please try again.", 500);
  }
}
