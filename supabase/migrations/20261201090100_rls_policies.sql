-- Row level security.
-- The helper predicates are SECURITY DEFINER because a policy on profiles that
-- itself selects from profiles would recurse infinitely.

create or replace function is_weh() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles
                 where user_id = auth.uid() and role in ('weh_admin','weh_member'));
$$;

create or replace function is_weh_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid() and role = 'weh_admin');
$$;

create or replace function my_org_ids() returns setof uuid
language sql security definer stable set search_path = public as $$
  select org_id from memberships where user_id = auth.uid();
$$;

create or replace function period_org_id(p uuid) returns uuid
language sql security definer stable set search_path = public as $$
  select org_id from mis_periods where id = p;
$$;

alter table profiles           enable row level security;
alter table organizations      enable row level security;
alter table memberships        enable row level security;
alter table metric_definitions enable row level security;
alter table documents          enable row level security;
alter table mis_periods        enable row level security;
alter table mis_metrics        enable row level security;
alter table extraction_runs    enable row level security;
alter table help_requests      enable row level security;
alter table enrichment_results enable row level security;

create policy profiles_select on profiles for select to authenticated
  using (user_id = auth.uid() or is_weh());
create policy profiles_update_own on profiles for update to authenticated
  using (user_id = auth.uid() or is_weh_admin())
  with check (user_id = auth.uid() or is_weh_admin());
create policy profiles_insert_admin on profiles for insert to authenticated
  with check (is_weh_admin());

-- Without this a founder could PATCH their own row to role='weh_admin',
-- because the policy above lets them update it.
create or replace function guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not is_weh_admin() then
    raise exception 'only a weh_admin may change a user role';
  end if;
  return new;
end;
$$;
create trigger profiles_guard_role before update on profiles
  for each row execute function guard_profile_role();

create policy orgs_select on organizations for select to authenticated
  using (is_weh() or id in (select my_org_ids()));
create policy orgs_write on organizations for insert to authenticated with check (is_weh());
create policy orgs_update on organizations for update to authenticated
  using (is_weh()) with check (is_weh());
create policy orgs_delete on organizations for delete to authenticated using (is_weh_admin());

create policy memberships_select on memberships for select to authenticated
  using (is_weh() or user_id = auth.uid());
create policy memberships_write on memberships for all to authenticated
  using (is_weh()) with check (is_weh());

create policy metrics_def_select on metric_definitions for select to authenticated using (true);
create policy metrics_def_write on metric_definitions for all to authenticated
  using (is_weh_admin()) with check (is_weh_admin());

create policy documents_select on documents for select to authenticated
  using (is_weh() or org_id in (select my_org_ids()));
create policy documents_insert on documents for insert to authenticated
  with check (is_weh() or org_id in (select my_org_ids()));
create policy documents_update on documents for update to authenticated
  using (is_weh() or org_id in (select my_org_ids()))
  with check (is_weh() or org_id in (select my_org_ids()));
create policy documents_delete on documents for delete to authenticated using (is_weh());

create policy periods_select on mis_periods for select to authenticated
  using (is_weh() or org_id in (select my_org_ids()));
create policy periods_insert on mis_periods for insert to authenticated
  with check (is_weh() or org_id in (select my_org_ids()));
create policy periods_update on mis_periods for update to authenticated
  using (is_weh() or (org_id in (select my_org_ids()) and status <> 'approved'))
  with check (is_weh() or org_id in (select my_org_ids()));
create policy periods_delete on mis_periods for delete to authenticated using (is_weh());

-- Approval is WEH's alone: a founder must not sign off their own numbers.
create or replace function guard_period_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and not is_weh() then
    raise exception 'only WEH may approve a reporting period';
  end if;
  return new;
end;
$$;
create trigger periods_guard_approval before update on mis_periods
  for each row execute function guard_period_approval();

create policy metrics_select on mis_metrics for select to authenticated
  using (is_weh() or period_org_id(period_id) in (select my_org_ids()));
create policy metrics_insert on mis_metrics for insert to authenticated
  with check (is_weh() or period_org_id(period_id) in (select my_org_ids()));
create policy metrics_update on mis_metrics for update to authenticated
  using (is_weh() or period_org_id(period_id) in (select my_org_ids()))
  with check (is_weh() or period_org_id(period_id) in (select my_org_ids()));
create policy metrics_delete on mis_metrics for delete to authenticated
  using (is_weh() or period_org_id(period_id) in (select my_org_ids()));

-- Reads stay WEH-only (raw_response is unreviewed model output), but a founder
-- uploading their own MIS has to be able to record the run.
create policy extraction_runs_select on extraction_runs for select to authenticated
  using (is_weh());
create policy extraction_runs_insert on extraction_runs for insert to authenticated
  with check (is_weh() or exists (
    select 1 from documents d where d.id = document_id and d.org_id in (select my_org_ids())));
create policy extraction_runs_update on extraction_runs for update to authenticated
  using (is_weh() or exists (
    select 1 from documents d where d.id = document_id and d.org_id in (select my_org_ids())))
  with check (is_weh() or exists (
    select 1 from documents d where d.id = document_id and d.org_id in (select my_org_ids())));

-- Base table is WEH-only for reads because resolution_note is internal;
-- founders read the my_help_requests view below.
create policy help_select_weh on help_requests for select to authenticated using (is_weh());
create policy help_insert on help_requests for insert to authenticated
  with check (is_weh() or org_id in (select my_org_ids()));
create policy help_update_weh on help_requests for update to authenticated
  using (is_weh()) with check (is_weh());
create policy help_delete_weh on help_requests for delete to authenticated using (is_weh_admin());

-- Personal contact data: WEH only, at every level.
create policy enrichment_weh on enrichment_results for all to authenticated
  using (is_weh()) with check (is_weh());

-- Runs as owner so it can read the WEH-only base table, but hardcodes the org
-- filter and omits every internal column.
create view my_help_requests as
  select id, org_id, type, subject, context, urgency, status,
         shared_with_founder, created_at, updated_at
  from help_requests
  where org_id in (select my_org_ids());

grant select on my_help_requests to authenticated;

-- Founders may insert a help request but must not SELECT the table, and a
-- plain insert...returning needs both rights. This hands back only the new id.
create or replace function create_help_request(
  p_org_id uuid, p_type text, p_subject text,
  p_context text default null, p_urgency text default 'normal',
  p_target_name text default null, p_target_company text default null,
  p_target_title text default null, p_target_linkedin_url text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not (is_weh() or p_org_id in (select my_org_ids())) then
    raise exception 'not permitted to raise a request for that company';
  end if;
  if coalesce(length(trim(p_subject)), 0) < 4 then
    raise exception 'subject is too short';
  end if;
  insert into help_requests (org_id, requested_by, type, subject, context, urgency,
                             target_name, target_company, target_title, target_linkedin_url)
  values (p_org_id, auth.uid(), p_type::help_type, trim(p_subject),
          nullif(trim(coalesce(p_context,'')),''), p_urgency::help_urgency,
          nullif(trim(coalesce(p_target_name,'')),''),
          nullif(trim(coalesce(p_target_company,'')),''),
          nullif(trim(coalesce(p_target_title,'')),''),
          nullif(trim(coalesce(p_target_linkedin_url,'')),''))
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function create_help_request(uuid,text,text,text,text,text,text,text,text) from public;
grant execute on function create_help_request(uuid,text,text,text,text,text,text,text,text) to authenticated;
