-- Sales stages: 7 clear stages replace 15 overlapping statuses.
-- Old statuses are switched off (not deleted) so past history still reads correctly;
-- each moved request gets a history row and keeps the old detail as its stage reason.
BEGIN;

ALTER TABLE public.sell_requests
  ADD COLUMN IF NOT EXISTS stage_reason text,
  ADD COLUMN IF NOT EXISTS pickup_at timestamptz,
  ADD COLUMN IF NOT EXISTS pickup_note text;

ALTER TABLE public.sell_leads
  ADD COLUMN IF NOT EXISTS converted_request_id bigint REFERENCES public.sell_requests(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sell_requests_pickup_at_idx ON public.sell_requests(pickup_at) WHERE pickup_at IS NOT NULL;

INSERT INTO public.sell_request_statuses(name, sort_order, is_active, is_system) VALUES
  ('New', 1, true, true), ('Contacting', 2, true, true), ('Interested', 3, true, true),
  ('Pickup booked', 4, true, true), ('Inspected', 5, true, true), ('Purchased', 6, true, true), ('Closed', 7, true, true)
ON CONFLICT (name) DO UPDATE SET sort_order = EXCLUDED.sort_order, is_active = true, is_system = true;

WITH m(old_name, new_name, reason) AS (VALUES
  ('Contacted', 'Contacting', 'Contacted'), ('Connected', 'Contacting', 'Connected'),
  ('RNR', 'Contacting', 'No answer'), ('Busy', 'Contacting', 'Line busy'),
  ('Switch-Off', 'Contacting', 'Phone switched off'), ('Reschedule', 'Contacting', 'Call back later'),
  ('Price-Issue', 'Inspected', 'Price issue'), ('Device Issue', 'Inspected', 'Phone issue found'),
  ('Converted', 'Purchased', NULL), ('Not Interested', 'Closed', 'Not interested'),
  ('Expired', 'Closed', 'Expired'), ('Rejected', 'Closed', 'Phone rejected')
), moved AS (
  UPDATE public.sell_requests r SET request_status = m.new_name, stage_reason = m.reason, updated_at = now()
  FROM m WHERE r.request_status = m.old_name
  RETURNING r.id, m.old_name, m.new_name
)
INSERT INTO public.sell_request_status_history(sell_request_id, old_status, new_status, reason)
SELECT id, old_name, new_name, 'Moved to the new sales stages (was ' || old_name || ')' FROM moved;

-- Leads keep their own short list: New, Contacting, Interested, Not interested, Converted.
UPDATE public.sell_leads SET status = CASE
  WHEN status IN ('Contacted','Connected','RNR','Busy','Switch-Off','Reschedule','Contacting') THEN 'Contacting'
  WHEN status IN ('Not Interested','Expired','Rejected','Price-Issue','Device Issue','Closed') THEN 'Not interested'
  WHEN status IN ('Converted','Purchased') THEN 'Converted'
  WHEN status = 'Interested' THEN 'Interested'
  ELSE 'New' END;

UPDATE public.sell_request_statuses SET is_active = false, is_system = false
WHERE name NOT IN ('New','Contacting','Interested','Pickup booked','Inspected','Purchased','Closed');

COMMIT;
