-- Apollo's async phone delivery arrives separately from the match response;
-- keep it alongside rather than overwriting the original payload.
alter table enrichment_results add column if not exists raw_webhook jsonb;
