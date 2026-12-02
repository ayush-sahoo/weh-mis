-- Both are now unreferenced: notes live in help_request_notes and founders read
-- help_requests directly under RLS.
drop view if exists my_help_requests;
alter table help_requests drop column if exists resolution_note;
