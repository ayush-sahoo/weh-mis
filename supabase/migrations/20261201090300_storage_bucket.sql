-- Private bucket for MIS source documents. Path: {org_id}/{yyyy-mm}/{filename}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mis-documents', 'mis-documents', false,
        31457280,  -- 30 MB, under Claude's 32 MB request ceiling for PDFs
        array['application/pdf',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'application/vnd.ms-excel','text/csv','text/plain'])
on conflict (id) do nothing;

-- Compare the first path segment as text, not uuid: casting a malformed path
-- would raise inside the policy rather than simply denying.
create policy mis_docs_select on storage.objects for select to authenticated
using (bucket_id = 'mis-documents'
       and (is_weh() or (storage.foldername(name))[1] in (select my_org_ids()::text)));

create policy mis_docs_insert on storage.objects for insert to authenticated
with check (bucket_id = 'mis-documents'
            and (is_weh() or (storage.foldername(name))[1] in (select my_org_ids()::text)));

create policy mis_docs_delete on storage.objects for delete to authenticated
using (bucket_id = 'mis-documents' and is_weh());
