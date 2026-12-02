-- Demo users for LOCAL DEVELOPMENT ONLY.
--
-- The password below is public knowledge, because this file is in the repo.
-- Never run this migration against anything reachable from the internet
-- without changing it first. The deployed instance uses credentials set out
-- of band, not these.

do $users$
declare
  u record;
  uid uuid;
  demo jsonb := '[
    {"email": "deepak@wehventures.com",     "name": "Deepak Gupta", "role": "weh_admin",  "org": null},
    {"email": "analyst@wehventures.com",    "name": "WEH Analyst",  "role": "weh_member", "org": null},
    {"email": "founder@chaiwala.example",   "name": "Riya Menon",   "role": "founder",    "org": "chaiwala-co"},
    {"email": "founder@ledgerloop.example", "name": "Arjun Rao",    "role": "founder",    "org": "ledgerloop"}
  ]'::jsonb;
begin
  for u in select * from jsonb_array_elements(demo) as e(v) loop
    if exists (select 1 from auth.users where email = u.v->>'email') then
      continue;
    end if;

    uid := gen_random_uuid();

    -- The token columns must be '' and not NULL. GoTrue scans them into
    -- non-nullable Go strings, so a NULL breaks the password grant with
    -- "Database error querying schema" — which looks nothing like the cause.
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data, is_sso_user, is_anonymous,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token,
      reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000',
      uid, 'authenticated', 'authenticated',
      u.v->>'email',
      crypt('CHANGE-ME-local-only', gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', u.v->>'name', 'role', u.v->>'role'),
      false, false,
      '', '', '', '', '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), uid, uid::text,
      jsonb_build_object('sub', uid::text, 'email', u.v->>'email', 'email_verified', true),
      'email', now(), now(), now()
    );

    -- handle_new_user() already created the profile from the metadata; make the
    -- role explicit in case the cast was skipped.
    update profiles
       set role = (u.v->>'role')::user_role, full_name = u.v->>'name'
     where user_id = uid;

    if u.v->>'org' is not null then
      insert into memberships (user_id, org_id, title)
      select uid, o.id, 'Founder' from organizations o where o.slug = u.v->>'org'
      on conflict (user_id, org_id) do nothing;
    end if;
  end loop;
end
$users$;
