# Database

The schema lives in `migrations/`, applied in filename order against the Supabase
project `weh-mis` (`zefiiqypqrwplnbdqcvr`, ap-south-1).

To stand the schema up somewhere new:

```bash
supabase link --project-ref <ref>
supabase db push
```

### What these filenames are, and are not

Applying them in order reproduces the live schema. They are **not** a mirror of
the project's own `schema_migrations` history:

- Filenames for the first batch are tidied timestamps, not the times those
  migrations were actually applied. Order is preserved, content is identical;
  only the version strings differ. `supabase migration list` will therefore show
  local and remote as divergent against this project even though the resulting
  schema matches.
- The live database also holds a `seed_demo_data` migration that is deliberately
  not here. Those rows were deleted when the real portfolio history was loaded,
  so re-creating them on a fresh database would be wrong.

Six migrations had been applied to the project without being committed and were
recovered from `supabase_migrations.schema_migrations` byte-for-byte: the
extraction-runs founder policy, the enrichment webhook column, the
help-request RPC, the Apollo digest fix, and the two view changes that exposed
reported EBITDA and moved burn onto it. If you apply a migration through the
dashboard or an MCP client, commit the file in the same change — otherwise the
repository stops describing the thing it deploys.

## Tests

```bash
psql "$DATABASE_URL" -f tests/derived_metrics.test.sql
```

Assertions over `mis_derived` — burn, margins, runway, growth — run inside a
transaction that is rolled back, so it is safe to point at any database
including production. A failing assertion raises, which aborts the transaction,
so a failure cannot leave fixtures behind either. `ALL ASSERTIONS PASSED` is the
only output on success.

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
