-- Inviting a founder normally needs the admin API and a service_role key.
-- This project deliberately holds no service_role key, so instead WEH records
-- an invite and the existing signup trigger claims it the first time that
-- person signs in with a magic link. No privileged key involved.

create table if not exists invites (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  org_id      uuid references organizations(id) on delete cascade,
  role        user_role not null default 'founder',
  title       text,
  invited_by  uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id)
);

-- One open invite per address. Accepted ones are kept as a record, which is
-- why this is a partial index rather than a plain unique constraint.
create unique index if not exists invites_one_open_per_email
  on invites (lower(email)) where accepted_at is null;

alter table invites enable row level security;

drop policy if exists invites_weh on invites;
create policy invites_weh on invites for all to authenticated
  using (is_weh()) with check (is_weh());

-- Signup now also claims a matching invite: it sets the role and links the
-- founder to their company, so a first sign-in lands in the right portal.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  inv invites%rowtype;
begin
  select * into inv
    from public.invites
   where lower(email) = lower(new.email)
     and accepted_at is null
   order by created_at desc
   limit 1;

  insert into public.profiles (user_id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(inv.role, (new.raw_user_meta_data->>'role')::user_role, 'founder')
  )
  on conflict (user_id) do nothing;

  if inv.id is not null then
    if inv.org_id is not null then
      insert into public.memberships (user_id, org_id, title)
      values (new.id, inv.org_id, coalesce(inv.title, 'Founder'))
      on conflict (user_id, org_id) do nothing;
    end if;

    update public.invites
       set accepted_at = now(), accepted_by = new.id
     where id = inv.id;
  end if;

  return new;
end;
$$;

revoke all on function handle_new_user() from public, anon, authenticated;
