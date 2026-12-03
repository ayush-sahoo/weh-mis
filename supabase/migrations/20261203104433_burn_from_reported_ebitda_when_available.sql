-- Burn was revenue less the itemised cost lines, with every missing line
-- treated as zero. For a company that files only revenue and EBITDA -- and
-- several do -- that produced a burn of minus its own revenue, i.e. the
-- portal claimed Animall generated 2.54 Cr in a month it lost 1.35 Cr.
--
-- Where the company states an EBITDA, that is now what burn is taken from.
-- It is their own figure and it accounts for costs our five line items do
-- not always capture: Jar's stated EBITDA is 1.6 Cr below revenue less our
-- lines, so the stated figure is the more conservative and the more honest.
-- Burn now also agrees with the EBITDA column sitting beside it instead of
-- quietly contradicting it.
--
-- Only where no EBITDA is reported does burn fall back to the cost lines,
-- and then only if at least one of them exists -- otherwise it is unknown,
-- which is what null is for.
create or replace view mis_derived as
with base as (
  select
    w.period_id, w.org_id, w.period_month, w.status, w.approved_at,
    w.revenue_net, w.revenue_gross, w.discounts, w.cogs, w.fulfilment_cost,
    w.packaging_cost, w.payment_gateway_cost, w.marketing_spend, w.salaries,
    w.other_opex, w.cash_balance, w.headcount, w.orders, w.ebitda,
    case when w.revenue_net is not null
      then w.revenue_net - coalesce(w.cogs, 0) - coalesce(w.fulfilment_cost, 0)
           - coalesce(w.packaging_cost, 0) - coalesce(w.payment_gateway_cost, 0)
    end as cm1,
    case when w.revenue_net is not null
      then w.revenue_net - coalesce(w.cogs, 0)
    end as gross_margin,
    coalesce(w.cogs, 0) + coalesce(w.fulfilment_cost, 0)
      + coalesce(w.packaging_cost, 0) + coalesce(w.payment_gateway_cost, 0)
      + coalesce(w.marketing_spend, 0) + coalesce(w.salaries, 0)
      + coalesce(w.other_opex, 0) as total_cost,
    -- Did the company itemise any cost at all this month?
    (w.cogs is not null or w.fulfilment_cost is not null
      or w.packaging_cost is not null or w.payment_gateway_cost is not null
      or w.marketing_spend is not null or w.salaries is not null
      or w.other_opex is not null) as has_costs
  from mis_wide w
), calc as (
  select
    b.period_id, b.org_id, b.period_month, b.status, b.approved_at,
    b.revenue_net, b.revenue_gross, b.discounts, b.cogs, b.fulfilment_cost,
    b.packaging_cost, b.payment_gateway_cost, b.marketing_spend, b.salaries,
    b.other_opex, b.cash_balance, b.headcount, b.orders, b.ebitda,
    b.cm1, b.gross_margin, b.total_cost,
    case when b.cm1 is not null then b.cm1 - coalesce(b.marketing_spend, 0) end as cm2,
    case
      when b.ebitda is not null then -b.ebitda
      when b.revenue_net is not null and b.has_costs then b.total_cost - b.revenue_net
    end as net_burn,
    case when b.orders > 0 and b.revenue_net is not null
      then b.revenue_net / b.orders
    end as aov
  from base b
), windowed as (
  select
    c.*,
    avg(c.net_burn) over (
      partition by c.org_id order by c.period_month rows between 2 preceding and current row
    ) as burn_3m_avg,
    lag(c.revenue_net) over (partition by c.org_id order by c.period_month) as prev_revenue,
    lag(c.period_month) over (partition by c.org_id order by c.period_month) as prev_month
  from calc c
)
select
  period_id, org_id, period_month, status, approved_at,
  revenue_net, revenue_gross, discounts, cogs, fulfilment_cost,
  packaging_cost, payment_gateway_cost, marketing_spend, salaries,
  other_opex, cash_balance, headcount, orders,
  cm1, cm2, gross_margin, total_cost, net_burn, aov,
  case when revenue_net > 0 then round(100 * cm1 / revenue_net, 2) end as cm1_pct,
  case when revenue_net > 0 then round(100 * cm2 / revenue_net, 2) end as cm2_pct,
  case when revenue_net > 0 then round(100 * gross_margin / revenue_net, 2) end as gross_margin_pct,
  case when burn_3m_avg > 0 and cash_balance is not null
    then round(cash_balance / burn_3m_avg, 1)
  end as runway_months,
  round(burn_3m_avg, 2) as burn_3m_avg,
  case when prev_month = (period_month - interval '1 mon')::date and prev_revenue > 0
    then round(100 * (revenue_net - prev_revenue) / prev_revenue, 1)
  end as revenue_mom,
  (select round(100 * (w.revenue_net - y.revenue_net) / y.revenue_net, 1)
     from mis_wide y
    where y.org_id = w.org_id
      and y.period_month = (w.period_month - interval '1 year')::date
      and y.revenue_net > 0) as revenue_yoy,
  ebitda,
  case when revenue_net > 0 then round(100 * ebitda / revenue_net, 1) end as ebitda_pct
from windowed w;
