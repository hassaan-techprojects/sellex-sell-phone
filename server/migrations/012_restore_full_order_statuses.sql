-- Restore the full SellEx operating status list used by every dashboard section.
-- Keep existing records and history; only normalize current collapsed legacy statuses.
BEGIN;

INSERT INTO public.sell_request_statuses(name, sort_order, is_active, is_system) VALUES
  ('New',1,true,true),
  ('Contacted',2,true,true),
  ('Interested',3,true,true),
  ('Not Interested',4,true,true),
  ('Pickup booked',5,true,true),
  ('Converted',6,true,true),
  ('Inspected',7,true,true),
  ('Expired',8,true,true),
  ('Purchased',9,true,true),
  ('Closed',10,true,true),
  ('RNR',11,true,true),
  ('Busy',12,true,true),
  ('Switch-Off',13,true,true),
  ('Reschedule',14,true,true),
  ('Price-Issue',15,true,true),
  ('Rejected',16,true,true),
  ('Connected',17,true,true),
  ('Device Issue',18,true,true)
ON CONFLICT (name) DO UPDATE
SET sort_order=EXCLUDED.sort_order, is_active=true, is_system=true;

-- Recover the specific legacy outcome where the previous migration stored it as stage_reason.
UPDATE public.sell_requests
SET request_status = CASE
  WHEN request_status='Contacting' AND stage_reason='Connected' THEN 'Connected'
  WHEN request_status='Contacting' AND stage_reason='No answer' THEN 'RNR'
  WHEN request_status='Contacting' AND stage_reason='Line busy' THEN 'Busy'
  WHEN request_status='Contacting' AND stage_reason='Phone switched off' THEN 'Switch-Off'
  WHEN request_status='Contacting' AND stage_reason='Call back later' THEN 'Reschedule'
  WHEN request_status='Contacting' THEN 'Contacted'
  WHEN request_status='Inspected' AND lower(COALESCE(stage_reason,''))='price issue' THEN 'Price-Issue'
  WHEN request_status='Inspected' AND lower(COALESCE(stage_reason,''))='phone issue found' THEN 'Device Issue'
  WHEN request_status='Closed' AND lower(COALESCE(stage_reason,''))='not interested' THEN 'Not Interested'
  WHEN request_status='Closed' AND lower(COALESCE(stage_reason,''))='expired' THEN 'Expired'
  WHEN request_status='Closed' AND lower(COALESCE(stage_reason,''))='phone rejected' THEN 'Rejected'
  ELSE request_status
END,
updated_at=now()
WHERE request_status IN ('Contacting','Inspected','Closed');

UPDATE public.sell_leads
SET status = CASE
  WHEN status='Contacting' THEN 'Contacted'
  WHEN lower(status)='not interested' THEN 'Not Interested'
  WHEN status='Phone switched off' THEN 'Switch-Off'
  WHEN status='Price issue' THEN 'Price-Issue'
  ELSE status
END
WHERE status IN ('Contacting','Not interested','Phone switched off','Price issue');

COMMIT;
