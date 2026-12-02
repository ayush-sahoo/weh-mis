-- Postgres grants EXECUTE on a new function to PUBLIC, and anon inherits that,
-- so revoking from `anon` alone does nothing. The revoke has to name PUBLIC.

-- Trigger functions need no caller privilege; they run as the table owner.
revoke all on function set_updated_at()        from public, anon, authenticated;
revoke all on function handle_new_user()       from public, anon, authenticated;
revoke all on function guard_profile_role()    from public, anon, authenticated;
revoke all on function guard_period_approval() from public, anon, authenticated;

-- RLS policy expressions are evaluated as the querying role, so these must stay
-- executable by `authenticated` or every policy using them fails. Granting
-- explicitly instead of relying on PUBLIC is what removes anon.
revoke all on function is_weh()            from public, anon;
revoke all on function is_weh_admin()      from public, anon;
revoke all on function my_org_ids()        from public, anon;
revoke all on function period_org_id(uuid) from public, anon;

grant execute on function is_weh()            to authenticated;
grant execute on function is_weh_admin()      to authenticated;
grant execute on function my_org_ids()        to authenticated;
grant execute on function period_org_id(uuid) to authenticated;

revoke all on function create_help_request(uuid,text,text,text,text,text,text,text,text)
  from public, anon;
grant execute on function create_help_request(uuid,text,text,text,text,text,text,text,text)
  to authenticated;
