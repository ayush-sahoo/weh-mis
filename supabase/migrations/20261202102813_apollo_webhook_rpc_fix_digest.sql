-- pgcrypto lives in the extensions schema, so digest() is not reachable from a
-- function pinned to search_path = public. md5 is core Postgres and always
-- available; it is used only to make the comparison length-independent, never
-- to store anything.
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
  expected text;
  has_phone boolean := p_phone is not null and length(trim(p_phone)) > 0;
begin
  select value into expected from app_secrets where key = 'apollo_webhook_secret';

  -- Fail closed if the secret was never configured.
  if expected is null or p_secret is null or length(p_secret) = 0 then
    raise exception 'unauthorized';
  end if;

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

revoke all on function apollo_apply_phone(uuid,text,text,jsonb) from public, authenticated;
grant execute on function apollo_apply_phone(uuid,text,text,jsonb) to anon;
