-- 007 Restore the published-state column used by the admin and customer catalogue APIs.
-- Existing catalogue models remain published by default so previously imported models stay visible.
ALTER TABLE device_catalog_models
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS device_catalog_models_published_idx
  ON device_catalog_models(brand_id, is_active, is_published);
