-- Internal notes move to their own WEH-only table, so help_requests has no
-- founder-unsafe columns left. That removes the reason the my_help_requests
-- SECURITY DEFINER view existed (dropped in the next migration).

create table if not exists help_request_notes (
  help_request_id uuid primary key references help_requests(id) on delete cascade,
  note            text,
  author          uuid references auth.users(id),
  updated_at      timestamptz not null default now()
);

alter table help_request_notes enable row level security;

drop policy if exists help_notes_weh on help_request_notes;
create policy help_notes_weh on help_request_notes for all to authenticated
  using (is_weh()) with check (is_weh());

drop trigger if exists help_request_notes_updated_at on help_request_notes;
create trigger help_request_notes_updated_at before update on help_request_notes
  for each row execute function set_updated_at();

insert into help_request_notes (help_request_id, note)
select id, resolution_note from help_requests where resolution_note is not null
on conflict (help_request_id) do nothing;

-- Founders may now read their own org's requests directly: every remaining
-- column is safe for the person who raised it.
drop policy if exists help_select_own on help_requests;
create policy help_select_own on help_requests for select to authenticated
  using (org_id in (select my_org_ids()));

-- search_path was mutable here
create or replace function set_updated_at() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
