import "server-only";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { slugify } from "@/lib/slug";

export { modelImage, slugify } from "@/lib/slug";

export type CatalogueModel = {
  id: number;
  name: string;
  slug: string;
  image_url: string | null;
  series: string | null;
  storages: string[];
  get_upto: number | null;
};


// Published, active models for a brand, with storage options sorted by size.
// Reads live data per request (prices and visibility are edited in the admin).
export async function getBrandModels(brandName: string): Promise<CatalogueModel[]> {
  await connection();
  const result = await db().query(
    `SELECT m.id, m.name, m.image_url, m.series,
       MAX(p.get_upto) FILTER (WHERE p.get_upto > 0 AND p.is_active) AS get_upto,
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
     LEFT JOIN device_model_prices p ON p.brand=b.name AND p.model=m.name AND p.storage=s.storage_label
     WHERE b.name=$1 AND b.is_active=true
     GROUP BY m.id, m.name, m.image_url, m.series
     ORDER BY m.name`,
    [brandName]
  );
  return result.rows.map((row) => ({ ...row, slug: slugify(row.name) }));
}

export async function getModelBySlug(brandName: string, modelSlug: string) {
  const models = await getBrandModels(brandName);
  return models.find((m) => m.slug === modelSlug) ?? null;
}
