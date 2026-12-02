# Database

The schema lives in `migrations/`, applied in filename order against the Supabase
project `weh-mis` (`zefiiqypqrwplnbdqcvr`, ap-south-1).

These files mirror what is already applied to that project. To stand the schema
up somewhere new:

```bash
supabase link --project-ref <ref>
supabase db push
```

## Shape

- `organizations` / `memberships` / `profiles` — companies, founders, roles
- `metric_definitions` — the metric catalogue. Adding a metric is one `INSERT`,
  not a migration; the extraction JSON schema is generated from these rows.
- `mis_periods` / `mis_metrics` — one row per company-month, metrics stored tall
- `documents` / `extraction_runs` — source files and what the model made of them
- `help_requests` / `enrichment_results` — founder asks and contact lookups
- `mis_wide` / `mis_derived` / `portfolio_latest` — read-time views. CM1, CM2,
  burn, runway and growth are derived here and never stored, so restating an
  input fixes every number downstream.

Internal notes on a founder request live in `help_request_notes`, a WEH-only
table, so `help_requests` itself holds nothing a founder should not see.

## Two things that are load-bearing

1. **Analytics views are `security_invoker = true`.** A Postgres view runs as its
   owner by default and bypasses RLS — without this, any founder could read the
   whole portfolio through `mis_derived`.
2. **RLS predicates are `SECURITY DEFINER` functions** (`is_weh()`,
   `my_org_ids()`, `period_org_id()`). A policy on `profiles` that itself selects
   from `profiles` recurses infinitely.

Two triggers enforce what policies cannot express: a founder cannot change their
own `role`, and a founder cannot set a period to `approved`.
