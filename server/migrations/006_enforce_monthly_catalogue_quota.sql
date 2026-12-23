ALTER TABLE device_catalog_api_usage DROP CONSTRAINT IF EXISTS device_catalog_api_usage_request_count_check;
ALTER TABLE device_catalog_api_usage ADD CONSTRAINT device_catalog_api_usage_request_count_check CHECK (request_count >= 0 AND request_count <= 14);
