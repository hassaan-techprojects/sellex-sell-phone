-- 005 Add purchase intake details without storing full device identifiers.
ALTER TABLE sell_purchases ADD COLUMN IF NOT EXISTS accessories_received TEXT;
ALTER TABLE sell_purchases ADD COLUMN IF NOT EXISTS device_identifier_last4 VARCHAR(4);
