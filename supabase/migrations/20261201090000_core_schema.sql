-- Core schema: people, companies, the metric catalogue, the reporting grain,
-- source documents and the Help-from-WEH tables.

create type user_role         as enum ('weh_admin','weh_member','founder');
create type business_model    as enum ('d2c','saas','marketplace','lending','other');
create type org_status        as enum ('active','exited','written_off');
create type period_status     as enum ('draft','extracted','needs_review','approved');
create type document_kind     as enum ('pdf','xlsx','csv','text');
create type document_status   as enum ('uploaded','parsing','parsed','failed');
create type help_type         as enum ('intro','question','hiring','other');
create type help_status       as enum ('new','in_progress','resolved','declined');
create type help_urgency      as enum ('low','normal','high');
create type enrichment_status as enum ('pending','partial','complete','failed','not_found');

create table profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  email      text,
  role       user_role not null default 'founder',
  created_at timestamptz not null default now()
);

create table organizations (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null,
  slug                    text not null unique,
  business_model          business_model not null default 'other',
  sector                  text,
  status                  org_status not null default 'active',
  website                 text,
  fund                    text,
  fiscal_year_start_month int not null default 4 check (fiscal_year_start_month between 1 and 12),
  reporting_currency      text not null default 'INR',
  first_cheque_date       date,
  created_at              timestamptz not null default now()
);

-- A join table rather than profiles.org_id, so a founder can sit on two
-- companies without a second source of truth.
create table memberships (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  org_id     uuid not null references organizations(id) on delete cascade,
  title      text,
  created_at timestamptz not null default now(),
  unique (user_id, org_id)
);
create index on memberships (user_id);
create index on memberships (org_id);

create table metric_definitions (
  key              text primary key,
  label            text not null,
  category         text not null,
  unit             text not null,
  business_models  business_model[] not null default '{}',  -- empty = all models
  is_core          boolean not null default false,
  is_derived       boolean not null default false,
  higher_is_better boolean not null default true,
  description      text,
  display_order    int not null default 100
);

create table documents (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organizations(id) on delete cascade,
  period_hint  date,
  storage_path text not null,
  file_name    text not null,
  mime_type    text,
  kind         document_kind not null,
  size_bytes   bigint,
  uploaded_by  uuid references auth.users(id),
  status       document_status not null default 'uploaded',
  error        text,
  created_at   timestamptz not null default now()
);
create index on documents (org_id, created_at desc);

create table mis_periods (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  period_month       date not null,
  status             period_status not null default 'draft',
  source_document_id uuid references documents(id) on delete set null,
  notes              text,
  submitted_by       uuid references auth.users(id),
  approved_by        uuid references auth.users(id),
  approved_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (org_id, period_month),
  constraint period_is_month_start check (date_trunc('month', period_month)::date = period_month)
);
create index on mis_periods (org_id, period_month desc);
create index on mis_periods (status);

-- Tall, not wide: a marketplace reports GMV, a lender reports AUM. Wide columns
-- would mean a migration per metric.
create table mis_metrics (
  id           uuid primary key default gen_random_uuid(),
  period_id    uuid not null references mis_periods(id) on delete cascade,
  metric_key   text not null references metric_definitions(key) on update cascade,
  value        numeric,
  confidence   numeric check (confidence >= 0 and confidence <= 1),
  source_page  int,
  source_quote text,
  is_flagged   boolean not null default false,
  edited_by    uuid references auth.users(id),
  created_at   timestamptz not null default now(),
  unique (period_id, metric_key)
);
create index on mis_metrics (period_id);
create index on mis_metrics (metric_key);

create table extraction_runs (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references documents(id) on delete cascade,
  period_id     uuid references mis_periods(id) on delete set null,
  model         text not null,
  status        text not null default 'running',
  input_tokens  int,
  output_tokens int,
  cost_usd      numeric,
  raw_response  jsonb,
  error         text,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index on extraction_runs (document_id, created_at desc);

create table help_requests (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  requested_by        uuid references auth.users(id),
  type                help_type not null default 'intro',
  subject             text not null,
  context             text,
  urgency             help_urgency not null default 'normal',
  target_name         text,
  target_company      text,
  target_title        text,
  target_linkedin_url text,
  status              help_status not null default 'new',
  assigned_to         uuid references auth.users(id),
  resolution_note     text,
  shared_with_founder text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index on help_requests (org_id, created_at desc);
create index on help_requests (status);

-- Personal contact data. RLS restricts this to WEH; founders never read it.
create table enrichment_results (
  id                uuid primary key default gen_random_uuid(),
  help_request_id   uuid not null references help_requests(id) on delete cascade,
  provider          text not null default 'apollo',
  status            enrichment_status not null default 'pending',
  requested_phone   boolean not null default false,
  person            jsonb,
  email             text,
  personal_emails   text[],
  phone             text,
  credits_estimated int not null default 0,
  credits_charged   int,
  raw               jsonb,
  raw_webhook       jsonb,
  requested_by      uuid references auth.users(id),
  error             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on enrichment_results (help_request_id);
create index on enrichment_results (created_at desc);

create or replace function set_updated_at() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger mis_periods_updated_at before update on mis_periods
  for each row execute function set_updated_at();
create trigger help_requests_updated_at before update on help_requests
  for each row execute function set_updated_at();
create trigger enrichment_results_updated_at before update on enrichment_results
  for each row execute function set_updated_at();

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, full_name, role)
  values (
    new.id, new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce((new.raw_user_meta_data->>'role')::user_role, 'founder')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();
