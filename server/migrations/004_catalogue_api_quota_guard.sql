-- 004 Guard the free device-catalogue API quota (14 calls/month on its Basic tier).
CREATE TABLE IF NOT EXISTS device_catalog_api_usage (
  usage_date DATE PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0 AND request_count <= 14),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS device_catalog_sync_logs (
  id BIGSERIAL PRIMARY KEY,
  brand VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('SUCCESS','EMPTY','FAILED')),
  imported_models INTEGER NOT NULL DEFAULT 0,
  imported_storages INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_catalog_sync_logs_created_idx ON device_catalog_sync_logs(created_at DESC);