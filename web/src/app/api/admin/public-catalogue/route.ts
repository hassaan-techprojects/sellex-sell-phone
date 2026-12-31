import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, ok, str } from "@/lib/http";

// Published models and their storage options for one brand.
export async function GET(request: NextRequest) {
  const brand = str(request.nextUrl.searchParams.get("brand"), 100);
  if (!brand) return fail("Choose a phone brand.");
  try {
    const result = await db().query(
      `SELECT m.id, m.name, m.image_url, m.series, b.image_url AS brand_image,
         COALESCE(
           json_agg(s.storage_label ORDER BY CASE
             WHEN RIGHT(s.storage_label,2)='TB'
               THEN LEFT(s.storage_label,LENGTH(s.storage_label)-2)::int*1024
             ELSE LEFT(s.storage_label,LENGTH(s.storage_label)-2)::int
           END) FILTER (WHERE s.id IS NOT NULL),
           '[]'::json
         ) AS storages
       FROM device_catalog_brands b
       JOIN device_catalog_models m ON m.brand_id=b.id AND m.is_active=true AND m.is_published=true
       LEFT JOIN device_catalog_storages s ON s.model_id=m.id AND s.is_active=true
       WHERE b.name=$1 AND b.is_active=true
       GROUP BY m.id, m.name, m.image_url, m.series, b.image_url
       ORDER BY m.name`,
      [brand]
    );
    return ok({ brand, models: result.rows });
  } catch (error) {
    console.error("Public catalogue:", (error as Error).message);
    return fail("Something went wrong. Please try again.", 500);
  }
}
