-- 009: Make all planned CRM contact dispositions available to staff.
-- This exposes the agreed lead statuses (including RNR, Busy and Not Interested)
-- in the visitor filters and per-lead status selector without rewriting old requests.
UPDATE sell_request_statuses
SET is_active = true
WHERE lower(replace(replace(name, '-', ' '), '_', ' ')) IN (
  'new', 'contacted', 'interested', 'not interested', 'converted',
  'expired', 'rnr', 'busy', 'switch off', 'reschedule', 'price issue',
  'purchased', 'connected', 'device issue'
);
