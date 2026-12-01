-- Analytics views.
-- security_invoker = true is load-bearing: a view runs as its owner by default
-- and bypasses RLS, which would let any founder read the whole portfolio.

create view mis_wide with (security_invoker = true) as
select
  p.id as period_id, p.org_id, p.period_month, p.status, p.approved_at,
  max(case when m.metric_key = 'revenue_net'          then m.value end) as revenue_net,
  max(case when m.metric_key = 'revenue_gross'        then m.value end) as revenue_gross,
  max(case when m.metric_key = 'discounts'            then m.value end) as discounts,
  max(case when m.metric_key = 'cogs'                 then m.value end) as cogs,
  max(case when m.metric_key = 'fulfilment_cost'      then m.value end) as fulfilment_cost,
  max(case when m.metric_key = 'packaging_cost'       then m.value end) as packaging_cost,
  max(case when m.metric_key = 'payment_gateway_cost' then m.value end) as payment_gateway_cost,
  max(case when m.metric_key = 'marketing_spend'      then m.value end) as marketing_spend,
  max(case when m.metric_key = 'salaries'             then m.value end) as salaries,
  max(case when m.metric_key = 'other_opex'           then m.value end) as other_opex,
  max(case when m.metric_key = 'cash_balance'         then m.value end) as cash_balance,
  max(case when m.metric_key = 'headcount'            then m.value end) as headcount,
  max(case when m.metric_key = 'orders'               then m.value end) as orders
from mis_periods p
left join mis_metrics m on m.period_id = p.id
group by p.id, p.org_id, p.period_month, p.status, p.approved_at;

create view mis_derived with (security_invoker = true) as
with base as (
  select w.*,
    -- CM1 = net revenue less the variable cost to deliver
    case when w.revenue_net is not null then
      w.revenue_net - coalesce(w.cogs,0) - coalesce(w.fulfilment_cost,0)
      - coalesce(w.packaging_cost,0) - coalesce(w.payment_gateway_cost,0) end as cm1,
    case when w.revenue_net is not null then w.revenue_net - coalesce(w.cogs,0) end as gross_margin,
    coalesce(w.cogs,0) + coalesce(w.fulfilment_cost,0) + coalesce(w.packaging_cost,0)
      + coalesce(w.payment_gateway_cost,0) + coalesce(w.marketing_spend,0)
      + coalesce(w.salaries,0) + coalesce(w.other_opex,0) as total_cost
  from mis_wide w
),
calc as (
  select b.*,
    -- CM2 = CM1 less customer acquisition
    case when b.cm1 is not null then b.cm1 - coalesce(b.marketing_spend,0) end as cm2,
    case when b.revenue_net is not null then b.total_cost - b.revenue_net end as net_burn,
    case when b.orders > 0 and b.revenue_net is not null then b.revenue_net / b.orders end as aov
  from base b
),
windowed as (
  select c.*,
    avg(c.net_burn) over (partition by c.org_id order by c.period_month
                          rows between 2 preceding and current row) as burn_3m_avg,
    lag(c.revenue_net)  over (partition by c.org_id order by c.period_month) as prev_revenue,
    lag(c.period_month) over (partition by c.org_id order by c.period_month) as prev_month
  from calc c
)
select
  w.period_id, w.org_id, w.period_month, w.status, w.approved_at,
  w.revenue_net, w.revenue_gross, w.discounts, w.cogs, w.fulfilment_cost,
  w.packaging_cost, w.payment_gateway_cost, w.marketing_spend, w.salaries,
  w.other_opex, w.cash_balance, w.headcount, w.orders,
  w.cm1, w.cm2, w.gross_margin, w.total_cost, w.net_burn, w.aov,
  case when w.revenue_net > 0 then round(100 * w.cm1 / w.revenue_net, 2) end as cm1_pct,
  case when w.revenue_net > 0 then round(100 * w.cm2 / w.revenue_net, 2) end as cm2_pct,
  case when w.revenue_net > 0 then round(100 * w.gross_margin / w.revenue_net, 2) end as gross_margin_pct,
  -- runway only means anything while actually burning
  case when w.burn_3m_avg > 0 and w.cash_balance is not null
       then round(w.cash_balance / w.burn_3m_avg, 1) end as runway_months,
  round(w.burn_3m_avg, 2) as burn_3m_avg,
  -- only call it month-on-month if the previous row really is last month
  case when w.prev_month = (w.period_month - interval '1 month')::date and w.prev_revenue > 0
       then round(100 * (w.revenue_net - w.prev_revenue) / w.prev_revenue, 1) end as revenue_mom,
  (select round(100 * (w.revenue_net - y.revenue_net) / y.revenue_net, 1)
     from mis_wide y
    where y.org_id = w.org_id
      and y.period_month = (w.period_month - interval '12 months')::date
      and y.revenue_net > 0) as revenue_yoy
from windowed w;

-- One row per company: latest approved month plus reporting freshness.
create view portfolio_latest with (security_invoker = true) as
with latest as (
  select distinct on (d.org_id) d.*
  from mis_derived d where d.status = 'approved'
  order by d.org_id, d.period_month desc
)
select
  o.id as org_id, o.name, o.slug, o.business_model, o.sector, o.status as org_status,
  o.fund, o.reporting_currency, o.first_cheque_date,
  l.period_month, l.revenue_net, l.revenue_mom, l.revenue_yoy,
  l.cm1, l.cm2, l.cm1_pct, l.cm2_pct, l.gross_margin_pct,
  l.net_burn, l.burn_3m_avg, l.runway_months, l.cash_balance, l.headcount, l.orders,
  case when l.period_month is null then null else
    (extract(year from date_trunc('month', now()) - interval '1 month') * 12
       + extract(month from date_trunc('month', now()) - interval '1 month'))
  - (extract(year from l.period_month) * 12 + extract(month from l.period_month)) end as months_stale,
  case
    when l.period_month is null then 'never'
    when (extract(year from date_trunc('month', now()) - interval '1 month') * 12
            + extract(month from date_trunc('month', now()) - interval '1 month'))
       - (extract(year from l.period_month) * 12 + extract(month from l.period_month)) <= 1 then 'current'
    when (extract(year from date_trunc('month', now()) - interval '1 month') * 12
            + extract(month from date_trunc('month', now()) - interval '1 month'))
       - (extract(year from l.period_month) * 12 + extract(month from l.period_month)) = 2 then 'late'
    else 'stale'
  end as reporting_freshness
from organizations o
left join latest l on l.org_id = o.id;
