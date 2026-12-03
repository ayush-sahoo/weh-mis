import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { PageHeader, StatTile } from '@/components/shell'
import { Badge, Delta } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import {
  BurnTrend,
  CashTrend,
  CostStructure,
  MarginTrend,
  RevenueTrend,
  type MonthRow,
} from '@/components/charts/company-charts'
import { MonthlyTable } from '@/components/monthly-table'
import { ModelMetrics } from '@/components/model-metrics'
import {
  BUSINESS_MODEL_LABELS,
  formatCurrency,
  formatMonth,
  formatMonths,
  formatNumber,
  formatPercent,
} from '@/lib/utils'
import { toDerivedRow } from '@/lib/metrics/types'

// Session-scoped data, so this segment blocks rather than prerendering a
// shell it would immediately replace.
export const instant = false


export default async function CompanyPage(props: PageProps<'/portfolio/[slug]'>) {
  const { slug } = await props.params
  const supabase = await createClient()

  const { data: org } = await supabase
    .from('organizations')
    .select('*')
    .eq('slug', slug)
    .maybeSingle()

  if (!org) notFound()

  const [{ data: derivedRaw }, { data: defs }, { data: modelValues }] = await Promise.all([
    supabase
      .from('mis_derived')
      .select('*')
      .eq('org_id', org.id)
      .eq('status', 'approved')
      .order('period_month', { ascending: true }),
    supabase
      .from('metric_definitions')
      .select('*')
      .contains('business_models', [org.business_model])
      .order('display_order'),
    supabase
      .from('mis_metrics')
      .select('metric_key, value, mis_periods!inner(org_id, period_month, status)')
      .eq('mis_periods.org_id', org.id)
      .eq('mis_periods.status', 'approved'),
  ])

  const history = (derivedRaw ?? []).map(toDerivedRow)
  const chartData = history as unknown as MonthRow[]
  const latest = history.at(-1) ?? null

  return (
    <>
      <PageHeader
        title={org.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">{BUSINESS_MODEL_LABELS[org.business_model]}</Badge>
            {org.sector ? <span className="text-sm text-fg-muted">{org.sector}</span> : null}
            {org.fund ? <span className="text-sm text-fg-subtle">· {org.fund}</span> : null}
            {org.status !== 'active' ? (
              <Badge tone="neutral">{String(org.status).replace('_', ' ')}</Badge>
            ) : null}
            {latest ? (
              <span className="text-sm text-fg-subtle">
                · latest {formatMonth(latest.period_month)}
              </span>
            ) : null}
          </span>
        }
        action={
          <Link
            href="/portfolio"
            className="text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline"
          >
            ← All companies
          </Link>
        }
      />

      {!latest ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm text-fg-muted">
              No approved reporting yet for {org.name}.
            </p>
          </CardBody>
        </Card>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
            <StatTile
              label="Net revenue"
              value={formatCurrency(latest.revenue_net)}
              foot={<Delta value={latest.revenue_mom} />}
            />
            <StatTile label="CM1" value={formatPercent(latest.cm1_pct)} foot={formatCurrency(latest.cm1)} />
            <StatTile
              label="CM2"
              value={formatPercent(latest.cm2_pct)}
              foot={formatCurrency(latest.cm2)}
              tone={latest.cm2_pct !== null && latest.cm2_pct < 0 ? 'bad' : undefined}
            />
            <StatTile
              label={latest.net_burn !== null && latest.net_burn <= 0 ? 'Cash generated' : 'Net burn'}
              value={
                latest.net_burn !== null && latest.net_burn <= 0
                  ? `+${formatCurrency(-latest.net_burn)}`
                  : formatCurrency(latest.net_burn)
              }
              foot="This month"
              tone={latest.net_burn !== null && latest.net_burn <= 0 ? 'good' : undefined}
            />
            <StatTile
              label="Runway"
              value={latest.runway_months === null ? '—' : formatMonths(latest.runway_months)}
              foot={latest.runway_months === null ? 'Not burning' : 'At 3-month avg burn'}
              tone={
                latest.runway_months === null
                  ? undefined
                  : latest.runway_months < 6
                    ? 'bad'
                    : latest.runway_months < 9
                      ? 'warn'
                      : undefined
              }
            />
            <StatTile
              label="Headcount"
              value={formatNumber(latest.headcount)}
              foot={`Cash ${formatCurrency(latest.cash_balance)}`}
            />
          </div>

          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Net revenue" subtitle="Monthly, approved periods only" />
              <CardBody>
                <RevenueTrend data={chartData} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader
                title="Margins"
                subtitle="CM1 = revenue less COGS, fulfilment, packaging and gateway. CM2 = CM1 less marketing."
              />
              <CardBody>
                <MarginTrend data={chartData} />
              </CardBody>
            </Card>
          </div>

          <Card className="mb-4">
            <CardHeader title="Cost base" subtitle="Where the money goes each month" />
            <CardBody>
              <CostStructure data={chartData} />
            </CardBody>
          </Card>

          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Closing cash" />
              <CardBody>
                <CashTrend data={chartData} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Net burn" subtitle="Green months are cash positive" />
              <CardBody>
                <BurnTrend data={chartData} />
              </CardBody>
            </Card>
          </div>

          <ModelMetrics
            model={org.business_model}
            definitions={defs ?? []}
            rows={modelValues ?? []}
          />

          <MonthlyTable rows={history} />
        </>
      )}
    </>
  )
}
