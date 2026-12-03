-- memberships.user_id and profiles.user_id both point at auth.users, but there
-- was no relationship *between* them, so PostgREST refused to embed a member's
-- profile in a company query (PGRST200) and the Companies page silently showed
-- nothing at all. Every membership necessarily has a profile — handle_new_user()
-- creates one on signup — so this key is real, not a trick to please the API.

do $$
declare orphans int;
begin
  select count(*) into orphans
    from memberships m
    left join profiles p on p.user_id = m.user_id
   where p.user_id is null;
  if orphans > 0 then
    raise exception 'cannot add key: % membership(s) have no profile', orphans;
  end if;
end $$;

alter table memberships drop constraint if exists memberships_profile_fkey;

alter table memberships
  add constraint memberships_profile_fkey
  foreign key (user_id) references profiles(user_id) on delete cascade;
