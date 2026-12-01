import { createClient } from '@/lib/supabase/server'
import { PageHeader, StatTile } from '@/components/shell'
import { PortfolioTable } from '@/components/portfolio-table'
import { formatCurrency, formatMonth, formatPercent } from '@/lib/utils'
import { median, toDerivedRow, toPortfolioRow, type DerivedRow } from '@/lib/metrics/types'

// Session-scoped data, so this segment blocks rather than prerendering a
// shell it would immediately replace.
export const instant = false


export default async function PortfolioPage() {
  const supabase = await createClient()

  const [{ data: latestRaw }, { data: historyRaw }] = await Promise.all([
    supabase.from('portfolio_latest').select('*'),
    supabase
      .from('mis_derived')
      .select('org_id, period_month, revenue_net, cm2_pct, status')
      .eq('status', 'approved')
      .order('period_month', { ascending: true }),
  ])

  const rows = (latestRaw ?? []).map(toPortfolioRow)
  const history = (historyRaw ?? []).map(toDerivedRow)

  // Sparkline series per company.
  const byOrg = new Map<string, DerivedRow[]>()
  for (const h of history) {
    const list = byOrg.get(h.org_id) ?? []
    list.push(h)
    byOrg.set(h.org_id, list)
  }
  const spark = Object.fromEntries(
    [...byOrg].map(([orgId, list]) => [
      orgId,
      list.slice(-12).map((r) => ({ period_month: r.period_month, revenue_net: r.revenue_net })),
    ]),
  )

  const active = rows.filter((r) => r.org_status === 'active')
  const latestMonth = rows
    .map((r) => r.period_month)
    .filter(Boolean)
    .sort()
    .at(-1)

  const revenueThisMonth = rows
    .filter((r) => r.period_month === latestMonth)
    .reduce((sum, r) => sum + (r.revenue_net ?? 0), 0)

  const medianCm2 = median(
    active.map((r) => r.cm2_pct).filter((v): v is number => v !== null),
  )
  const shortRunway = active.filter(
    (r) => r.runway_months !== null && r.runway_months < 9,
  ).length
  const overdue = rows.filter(
    (r) => r.reporting_freshness === 'stale' || r.reporting_freshness === 'never',
  ).length

  return (
    <>
      <PageHeader
        title="Portfolio"
        subtitle={
          latestMonth
            ? `${active.length} active companies · latest approved month ${formatMonth(latestMonth)}`
            : `${active.length} active companies`
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Revenue, latest month"
          value={formatCurrency(revenueThisMonth)}
          foot={latestMonth ? formatMonth(latestMonth) : undefined}
        />
        <StatTile
          label="Median CM2"
          value={medianCm2 === null ? '—' : formatPercent(medianCm2)}
          foot="Across active companies"
        />
        <StatTile
          label="Runway under 9 months"
          value={shortRunway}
          foot={shortRunway ? 'Needs attention' : 'None'}
          tone={shortRunway > 0 ? 'warn' : undefined}
        />
        <StatTile
          label="Reporting overdue"
          value={overdue}
          foot={overdue ? 'Three or more months behind' : 'All current'}
          tone={overdue > 0 ? 'bad' : 'good'}
        />
      </div>

      <PortfolioTable rows={rows} spark={spark} />
    </>
  )
}
