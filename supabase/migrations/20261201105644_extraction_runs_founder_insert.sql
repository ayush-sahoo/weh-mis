-- A founder uploading their own MIS has to be able to record the run.
-- Reads stay WEH-only: raw_response holds unreviewed model output.
drop policy if exists extraction_runs_weh on extraction_runs;

create policy extraction_runs_select on extraction_runs for select to authenticated
  using (is_weh());

create policy extraction_runs_insert on extraction_runs for insert to authenticated
  with check (
    is_weh()
    or exists (
      select 1 from documents d
      where d.id = document_id and d.org_id in (select my_org_ids())
    )
  );

create policy extraction_runs_update on extraction_runs for update to authenticated
  using (
    is_weh()
    or exists (
      select 1 from documents d
      where d.id = document_id and d.org_id in (select my_org_ids())
    )
  )
  with check (
    is_weh()
    or exists (
      select 1 from documents d
      where d.id = document_id and d.org_id in (select my_org_ids())
    )
  );
