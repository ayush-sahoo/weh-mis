-- Arithmetic tests for mis_derived, the view the whole portal reads from.
--
-- Run against any database that has the migrations applied:
--
--   psql "$DATABASE_URL" -f supabase/tests/derived_metrics.test.sql
--
-- Everything happens inside a transaction that is rolled back at the end, so it
-- is safe against production: no fixture survives the run. A failing assertion
-- raises, which aborts the transaction, so a failure cannot leave rows behind
-- either. Silence plus "ALL ASSERTIONS PASSED" is a pass.
--
-- These cases exist because the view got this wrong once. Burn was revenue less
-- the itemised cost lines with every missing line counted as zero, so a company
-- filing only revenue, EBITDA and cash got a burn of minus its own revenue --
-- the portal reported Animall generating 2.54 Cr in a month it lost 1.35 Cr.
-- Case A is that company.

begin;

create function pg_temp.assert(cond boolean, what text) returns void
language plpgsql as $$
begin
  -- `is not true` and not `= false`, so a null comparison fails loudly rather
  -- than passing quietly, which is how an arithmetic bug hides.
  if cond is not true then
    raise exception 'FAILED: %', what;
  end if;
end $$;

create function pg_temp.near(a numeric, b numeric, tol numeric default 0.01) returns boolean
language sql immutable as $$
  select a is not null and b is not null and abs(a - b) <= tol;
$$;

-- A company with one month of whatever metrics are given.
create function pg_temp.seed(p_slug text, p_month date, p_metrics jsonb) returns uuid
language plpgsql as $$
declare
  v_org    uuid;
  v_period uuid;
begin
  select id into v_org from organizations where slug = p_slug;
  if v_org is null then
    insert into organizations (name, slug, business_model)
    values (p_slug, p_slug, 'other')
    returning id into v_org;
  end if;

  insert into mis_periods (org_id, period_month, status)
  values (v_org, p_month, 'needs_review')
  returning id into v_period;

  insert into mis_metrics (period_id, metric_key, value)
  select v_period, key, (value #>> '{}')::numeric
  from jsonb_each(p_metrics)
  where value <> 'null'::jsonb;

  return v_org;
end $$;

do $$
declare
  d record;
begin
  ---------------------------------------------------------------------------
  -- Case A: reports EBITDA and cash but itemises no costs at all.
  -- Animall, June 2026. Burn must come from the stated EBITDA.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-a-no-cost-lines', '2026-06-01', jsonb_build_object(
    'revenue_net', 25398000, 'ebitda', -13473000, 'cash_balance', 338220000));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-a-no-cost-lines');

  perform pg_temp.assert(pg_temp.near(d.net_burn, 13473000),
    'A: burn is the stated EBITDA negated, got ' || coalesce(d.net_burn::text, 'null'));
  perform pg_temp.assert(d.net_burn > 0,
    'A: a company that lost money must not read as generating cash');
  perform pg_temp.assert(pg_temp.near(d.ebitda, -13473000), 'A: reported EBITDA is carried through');
  perform pg_temp.assert(pg_temp.near(d.ebitda_pct, -53.0, 0.05), 'A: EBITDA margin');
  -- Runway follows burn, so it exists now where it used to be absent.
  perform pg_temp.assert(pg_temp.near(d.runway_months, 25.1, 0.05),
    'A: runway is cash over burn, got ' || coalesce(d.runway_months::text, 'null'));

  ---------------------------------------------------------------------------
  -- Case B: reports EBITDA *and* cost lines that do not reconcile with it.
  -- Jar, September 2026. The stated figure wins: it accounts for costs the
  -- five line items do not capture, and is the more conservative of the two.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-b-ebitda-beats-lines', '2026-09-01', jsonb_build_object(
    'revenue_net', 539135857.7, 'cogs', 156526623.9, 'marketing_spend', 73913630.55,
    'salaries', 56257765.42, 'other_opex', 64633489.79, 'ebitda', 171740852.8));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-b-ebitda-beats-lines');

  perform pg_temp.assert(pg_temp.near(d.net_burn, -171740852.8),
    'B: burn comes from the stated EBITDA, got ' || coalesce(d.net_burn::text, 'null'));
  perform pg_temp.assert(not pg_temp.near(d.net_burn, -187804348.04),
    'B: burn must NOT be revenue less the cost lines when an EBITDA is stated');
  perform pg_temp.assert(d.net_burn < 0, 'B: a profitable month reads as cash generated');
  -- The cost lines are still exposed; only burn changed its source.
  perform pg_temp.assert(pg_temp.near(d.total_cost, 351331509.66), 'B: total cost still summed');
  perform pg_temp.assert(pg_temp.near(d.cm1, 382609233.8), 'B: CM1 is revenue less COGS');
  perform pg_temp.assert(pg_temp.near(d.cm2, 308695603.25), 'B: CM2 is CM1 less marketing');
  perform pg_temp.assert(pg_temp.near(d.cm1_pct, 71.0, 0.05), 'B: CM1 %');
  perform pg_temp.assert(pg_temp.near(d.ebitda_pct, 31.9, 0.05), 'B: EBITDA %');

  ---------------------------------------------------------------------------
  -- Case C: no EBITDA reported, costs itemised. Falls back to the cost lines.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-c-no-ebitda', '2026-05-01', jsonb_build_object(
    'revenue_net', 1000000, 'cogs', 400000, 'salaries', 800000));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-c-no-ebitda');

  perform pg_temp.assert(pg_temp.near(d.net_burn, 200000),
    'C: with no EBITDA, burn is total cost less revenue');
  perform pg_temp.assert(d.ebitda is null, 'C: EBITDA stays null, never inferred');
  perform pg_temp.assert(d.ebitda_pct is null, 'C: no EBITDA means no margin');

  ---------------------------------------------------------------------------
  -- Case D: revenue only -- no EBITDA, no cost line anywhere.
  -- The regression that started all this. Burn is unknown, so it is null.
  -- It must never be minus the revenue.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-d-revenue-only', '2026-04-01', jsonb_build_object(
    'revenue_net', 1000000));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-d-revenue-only');

  perform pg_temp.assert(d.net_burn is null,
    'D: burn with nothing to compute it from is null, got ' || coalesce(d.net_burn::text, 'null'));
  perform pg_temp.assert(not pg_temp.near(coalesce(d.net_burn, 0), -1000000),
    'D: burn must NOT be minus the revenue');
  perform pg_temp.assert(d.runway_months is null, 'D: no burn means no runway');

  ---------------------------------------------------------------------------
  -- Case E: pre-revenue month that still reports an EBITDA. Fragaria.
  -- A margin needs a positive revenue base; the loss itself is still known.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-e-pre-revenue', '2026-09-01', jsonb_build_object(
    'revenue_net', 0, 'ebitda', -4200000));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-e-pre-revenue');

  perform pg_temp.assert(pg_temp.near(d.net_burn, 4200000), 'E: burn known without revenue');
  perform pg_temp.assert(d.ebitda_pct is null, 'E: no margin on zero revenue');
  perform pg_temp.assert(d.cm1_pct is null, 'E: no CM1 % on zero revenue either');

  ---------------------------------------------------------------------------
  -- Case F: a single cost line reported as exactly zero still counts as
  -- itemised, so burn is computed rather than treated as unknown.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-f-zero-cost-line', '2026-07-01', jsonb_build_object(
    'revenue_net', 1000000, 'marketing_spend', 0));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-f-zero-cost-line');

  perform pg_temp.assert(pg_temp.near(d.net_burn, -1000000),
    'F: a reported zero is a reported cost, not a missing one');

  ---------------------------------------------------------------------------
  -- Case G: the trailing average the Burn column shows and runway divides by.
  -- Three consecutive months burning 1, 2 and 3 crore average to 2 crore.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-g-trailing-average', '2026-01-01', jsonb_build_object(
    'revenue_net', 5000000, 'ebitda', -10000000));
  perform pg_temp.seed('zz-test-g-trailing-average', '2026-02-01', jsonb_build_object(
    'revenue_net', 5000000, 'ebitda', -20000000));
  perform pg_temp.seed('zz-test-g-trailing-average', '2026-03-01', jsonb_build_object(
    'revenue_net', 5000000, 'ebitda', -30000000, 'cash_balance', 60000000));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-g-trailing-average')
     and period_month = '2026-03-01';

  perform pg_temp.assert(pg_temp.near(d.net_burn, 30000000), 'G: the month''s own burn');
  perform pg_temp.assert(pg_temp.near(d.burn_3m_avg, 20000000),
    'G: three-month average, got ' || coalesce(d.burn_3m_avg::text, 'null'));
  perform pg_temp.assert(pg_temp.near(d.runway_months, 3.0, 0.05),
    'G: runway divides cash by the trailing average, not the latest month');

  -- Month-on-month growth needs the previous month to be adjacent.
  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-g-trailing-average')
     and period_month = '2026-02-01';
  perform pg_temp.assert(pg_temp.near(d.revenue_mom, 0.0, 0.05), 'G: flat revenue is 0% MoM');

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-g-trailing-average')
     and period_month = '2026-01-01';
  perform pg_temp.assert(d.revenue_mom is null,
    'G: the first month has nothing to compare against');

  ---------------------------------------------------------------------------
  -- Case H: a gap in reporting must not be read as growth from the month
  -- before the gap. MoM is only defined for consecutive months.
  ---------------------------------------------------------------------------
  perform pg_temp.seed('zz-test-h-gap', '2026-01-01', jsonb_build_object('revenue_net', 1000000));
  perform pg_temp.seed('zz-test-h-gap', '2026-04-01', jsonb_build_object('revenue_net', 2000000));

  select * into d from mis_derived
   where org_id = (select id from organizations where slug = 'zz-test-h-gap')
     and period_month = '2026-04-01';
  perform pg_temp.assert(d.revenue_mom is null,
    'H: March is missing, so April has no month-on-month figure');

  raise notice 'ALL ASSERTIONS PASSED';
end $$;

rollback;
