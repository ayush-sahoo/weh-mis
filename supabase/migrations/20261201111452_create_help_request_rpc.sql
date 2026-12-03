-- Founders may insert a help request but must not SELECT the table, because
-- resolution_note is internal. A plain insert...returning needs both rights,
-- so creation goes through this function instead: it returns only the new id,
-- and internal columns stay structurally unreachable.
create or replace function create_help_request(
  p_org_id              uuid,
  p_type                text,
  p_subject             text,
  p_context             text default null,
  p_urgency             text default 'normal',
  p_target_name         text default null,
  p_target_company      text default null,
  p_target_title        text default null,
  p_target_linkedin_url text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if not (is_weh() or p_org_id in (select my_org_ids())) then
    raise exception 'not permitted to raise a request for that company';
  end if;

  if coalesce(length(trim(p_subject)), 0) < 4 then
    raise exception 'subject is too short';
  end if;

  insert into help_requests (
    org_id, requested_by, type, subject, context, urgency,
    target_name, target_company, target_title, target_linkedin_url
  ) values (
    p_org_id, auth.uid(), p_type::help_type, trim(p_subject),
    nullif(trim(coalesce(p_context, '')), ''), p_urgency::help_urgency,
    nullif(trim(coalesce(p_target_name, '')), ''),
    nullif(trim(coalesce(p_target_company, '')), ''),
    nullif(trim(coalesce(p_target_title, '')), ''),
    nullif(trim(coalesce(p_target_linkedin_url, '')), '')
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function create_help_request(uuid,text,text,text,text,text,text,text,text) from public;
grant execute on function create_help_request(uuid,text,text,text,text,text,text,text,text) to authenticated;
