-- Staff profile details and soft removal for the Admin users page.
-- Additive only: existing rows keep their values, new columns start empty.
ALTER TABLE public.admin_users ADD COLUMN IF NOT EXISTS mobile_number varchar(20);
ALTER TABLE public.admin_users ADD COLUMN IF NOT EXISTS photo text;
-- A removed account is hidden from the list and cannot sign in; its history stays.
ALTER TABLE public.admin_users ADD COLUMN IF NOT EXISTS removed_at timestamptz;
