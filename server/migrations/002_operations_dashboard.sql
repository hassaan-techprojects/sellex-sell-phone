-- 002 SellEx operations dashboard foundation
-- Additive migration: preserves all existing customers, applications and valuation data.

CREATE TABLE IF NOT EXISTS admin_followups (
  id BIGSERIAL PRIMARY KEY,
  sell_request_id BIGINT NOT NULL REFERENCES sell_requests(id) ON DELETE CASCADE,
  customer_id BIGINT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  due_at TIMESTAMPTZ NOT NULL,
  priority VARCHAR(12) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH')),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','COMPLETED','CANCELLED')),
  note TEXT,
  created_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  completed_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_followups_due_idx ON admin_followups(status, due_at);
CREATE INDEX IF NOT EXISTS admin_followups_request_idx ON admin_followups(sell_request_id);

CREATE TABLE IF NOT EXISTS sell_purchases (
  id BIGSERIAL PRIMARY KEY,
  sell_request_id BIGINT UNIQUE REFERENCES sell_requests(id) ON DELETE SET NULL,
  customer_id BIGINT REFERENCES customers(id) ON DELETE SET NULL,
  request_id_snapshot VARCHAR(100),
  brand VARCHAR(100) NOT NULL,
  model VARCHAR(180) NOT NULL,
  storage VARCHAR(60) NOT NULL DEFAULT '',
  purchase_price NUMERIC(12,2) NOT NULL CHECK (purchase_price >= 0),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING','PAID','PARTIAL','REFUNDED')),
  payment_method VARCHAR(40),
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT,
  created_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sell_purchases_date_idx ON sell_purchases(purchased_at DESC);

CREATE TABLE IF NOT EXISTS sell_inventory (
  id BIGSERIAL PRIMARY KEY,
  purchase_id BIGINT NOT NULL UNIQUE REFERENCES sell_purchases(id) ON DELETE CASCADE,
  inventory_status VARCHAR(24) NOT NULL DEFAULT 'INSPECTION' CHECK (inventory_status IN ('INSPECTION','REPAIR','READY','SOLD','WRITTEN_OFF')),
  repair_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (repair_cost >= 0),
  other_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  resale_price NUMERIC(12,2) CHECK (resale_price IS NULL OR resale_price >= 0),
  sold_at TIMESTAMPTZ,
  condition_notes TEXT,
  updated_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sell_inventory_status_idx ON sell_inventory(inventory_status);

CREATE TABLE IF NOT EXISTS sell_expenses (
  id BIGSERIAL PRIMARY KEY,
  purchase_id BIGINT REFERENCES sell_purchases(id) ON DELETE SET NULL,
  category VARCHAR(80) NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT,
  created_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sell_expenses_date_idx ON sell_expenses(expense_date DESC);

CREATE TABLE IF NOT EXISTS sell_partners (
  id BIGSERIAL PRIMARY KEY,
  partner_name VARCHAR(160) NOT NULL,
  phone VARCHAR(40),
  email VARCHAR(180),
  city VARCHAR(120),
  partner_type VARCHAR(60) NOT NULL DEFAULT 'REFERRAL',
  commission_type VARCHAR(16) NOT NULL DEFAULT 'FIXED' CHECK (commission_type IN ('FIXED','PERCENT')),
  commission_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (commission_value >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sell_visitor_events (
  id BIGSERIAL PRIMARY KEY,
  event_name VARCHAR(80) NOT NULL,
  page_path VARCHAR(300),
  brand VARCHAR(100),
  device_type VARCHAR(30),
  session_key VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sell_visitor_events_date_idx ON sell_visitor_events(created_at DESC);

CREATE TABLE IF NOT EXISTS admin_user_permissions (
  id BIGSERIAL PRIMARY KEY,
  admin_user_id BIGINT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  permission_key VARCHAR(80) NOT NULL,
  is_allowed BOOLEAN NOT NULL DEFAULT false,
  updated_by BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(admin_user_id, permission_key)
);

CREATE TABLE IF NOT EXISTS device_catalog_brands (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  source_name VARCHAR(100),
  source_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS device_catalog_models (
  id BIGSERIAL PRIMARY KEY,
  brand_id BIGINT NOT NULL REFERENCES device_catalog_brands(id) ON DELETE CASCADE,
  name VARCHAR(180) NOT NULL,
  image_url TEXT,
  series VARCHAR(100),
  external_id VARCHAR(180),
  source_name VARCHAR(100),
  source_updated_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(brand_id, name)
);
CREATE TABLE IF NOT EXISTS device_catalog_storages (
  id BIGSERIAL PRIMARY KEY,
  model_id BIGINT NOT NULL REFERENCES device_catalog_models(id) ON DELETE CASCADE,
  storage_label VARCHAR(60) NOT NULL,
  external_id VARCHAR(180),
  source_name VARCHAR(100),
  source_updated_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(model_id, storage_label)
);
CREATE INDEX IF NOT EXISTS device_catalog_models_brand_idx ON device_catalog_models(brand_id, is_active);
CREATE INDEX IF NOT EXISTS device_catalog_storages_model_idx ON device_catalog_storages(model_id, is_active);

ALTER TABLE device_model_prices ADD COLUMN IF NOT EXISTS catalog_storage_id BIGINT REFERENCES device_catalog_storages(id) ON DELETE SET NULL;
ALTER TABLE device_model_prices ADD COLUMN IF NOT EXISTS change_note TEXT;
