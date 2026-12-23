-- 007: Explicit catalogue publishing. Existing records stay unpublished until reviewed.
ALTER TABLE device_catalog_models
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS device_catalog_models_published_idx
  ON device_catalog_models(brand_id, is_published, is_active);

-- No prices are created here. Every offer remains an explicit admin decision.
