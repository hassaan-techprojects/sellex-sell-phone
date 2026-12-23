-- SellEx Admin CRM schema (additive; safe to apply more than once).
ALTER TABLE public.sell_requests
  ADD COLUMN IF NOT EXISTS front_photo_key text,
  ADD COLUMN IF NOT EXISTS back_photo_key text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS assigned_to bigint;

CREATE TABLE IF NOT EXISTS public.admin_users (
  id bigserial PRIMARY KEY,
  full_name varchar(150) NOT NULL,
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role varchar(20) NOT NULL CHECK (role IN ('ADMIN','ANALYST')),
  is_active boolean NOT NULL DEFAULT true,
  created_by bigint REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sell_requests_assigned_to_fkey') THEN
    ALTER TABLE public.sell_requests
      ADD CONSTRAINT sell_requests_assigned_to_fkey
      FOREIGN KEY (assigned_to) REFERENCES public.admin_users(id) ON DELETE SET NULL;
  END IF;
END $;

CREATE TABLE IF NOT EXISTS public.sell_request_statuses (
  id bigserial PRIMARY KEY,
  name varchar(60) NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.sell_request_statuses (name, sort_order, is_system)
VALUES
 ('New',1,true),('Contacted',2,false),('Interested',3,false),
 ('Not Interested',4,false),('Converted',5,false),('Expired',6,false),
 ('RNR',7,false),('Busy',8,false),('Switch-Off',9,false),
 ('Reschedule',10,false),('Price-Issue',11,false),('Purchased',12,true),
 ('Rejected',13,true)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sell_request_status_history (
  id bigserial PRIMARY KEY,
  sell_request_id bigint NOT NULL REFERENCES public.sell_requests(id) ON DELETE CASCADE,
  old_status varchar(60),
  new_status varchar(60) NOT NULL,
  changed_by bigint REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sell_request_status_history_request_idx
  ON public.sell_request_status_history(sell_request_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sell_request_notes (
  id bigserial PRIMARY KEY,
  sell_request_id bigint NOT NULL REFERENCES public.sell_requests(id) ON DELETE CASCADE,
  note text NOT NULL,
  created_by bigint REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sell_request_notes_request_idx
  ON public.sell_request_notes(sell_request_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id bigserial PRIMARY KEY,
  actor_id bigint REFERENCES public.admin_users(id) ON DELETE SET NULL,
  action varchar(100) NOT NULL,
  entity_type varchar(60) NOT NULL,
  entity_id varchar(100),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx
  ON public.admin_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.device_model_prices (
  id bigserial PRIMARY KEY,
  brand varchar(80) NOT NULL,
  model varchar(160) NOT NULL,
  storage varchar(80) NOT NULL DEFAULT '',
  get_upto numeric(12,2) NOT NULL CHECK (get_upto >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by bigint REFERENCES public.admin_users(id) ON DELETE SET NULL,
  updated_by bigint REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (brand, model, storage)
);

CREATE INDEX IF NOT EXISTS sell_requests_status_created_idx
  ON public.sell_requests(request_status, created_at DESC);
CREATE INDEX IF NOT EXISTS sell_requests_created_idx
  ON public.sell_requests(created_at DESC);
