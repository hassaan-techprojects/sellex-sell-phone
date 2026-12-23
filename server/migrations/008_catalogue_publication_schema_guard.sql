-- 008: Ensure the catalogue publication flag exists in every SellEx database.
-- Safe to run more than once. Existing publication choices are preserved.
ALTER TABLE device_catalog_models
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE device_catalog_models
  ALTER COLUMN is_published SET DEFAULT true;

CREATE INDEX IF NOT EXISTS device_catalog_models_published_idx
  ON device_catalog_models(brand_id, is_active, is_published);
