-- Lets the Apollo phone webhook write its one column without a service_role key.
--
-- The service_role key bypasses all RLS. Holding it in a web app's environment
-- so that a webhook can set a single column is a poor trade: anything that
-- could read the environment would hold unrestricted access to the database.
-- Instead the webhook reaches Postgres as `anon` — which RLS denies on every
-- table — and its only capability is this one function, gated by the shared
-- secret it already carries.

create table if not exists app_secrets (
  key   text primary key,
  value text not null
);

-- RLS enabled with no policies at all: unreachable through the API by any
-- role. Only SECURITY DEFINER functions, running as the owner, can read it.
alter table app_secrets enable row level security;

-- Set the real value out of band; it must match APOLLO_WEBHOOK_SECRET in the
-- deployment environment. Never commit the live value to this repository.
insert into app_secrets (key, value)
values ('apollo_webhook_secret', 'set-me-out-of-band')
on conflict (key) do nothing;

create or replace function apollo_apply_phone(
  p_ref     uuid,
  p_secret  text,
  p_phone   text,
  p_payload jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  expected  text;
  has_phone boolean := p_phone is not null and length(trim(p_phone)) > 0;
begin
  select value into expected from app_secrets where key = 'apollo_webhook_secret';

  -- Fail closed if the secret was never configured.
  if expected is null or p_secret is null or length(p_secret) = 0 then
    raise exception 'unauthorized';
  end if;

  -- md5 only to make the comparison length-independent, so a mismatch cannot
  -- be timed. pgcrypto's digest() is not reachable from search_path = public.
  if md5(p_secret) <> md5(expected) then
    raise exception 'unauthorized';
  end if;

  update enrichment_results
     set phone       = case when has_phone then trim(p_phone) else phone end,
         status      = case when has_phone then 'complete'::enrichment_status
                            else 'partial'::enrichment_status end,
         raw_webhook = p_payload,
         error       = case when has_phone then null
                            else 'Apollo returned no phone number for this person.' end
   where id = p_ref;

  return found;
end;
$$;

-- The webhook has no user session, so it arrives as `anon`. This is the single
-- function anon may call anywhere in the schema, and the secret is the gate.
revoke all on function apollo_apply_phone(uuid,text,text,jsonb) from public, authenticated;
grant execute on function apollo_apply_phone(uuid,text,text,jsonb) to anon;
