import Link from 'next/link'
import { requireFounder } from '@/lib/auth'
import { orgParam, resolveFounderOrg } from '@/lib/founder-org'
import { CompanyPicker } from '@/components/company-picker'
import { createClient } from '@/lib/supabase/server'
import { PageHeader, StatTile } from '@/components/shell'
import { Badge, Delta } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { MarginTrend, RevenueTrend, type MonthRow } from '@/components/charts/company-charts'
import { MonthlyTable } from '@/components/monthly-table'
import {
  BUSINESS_MODEL_LABELS,
  formatCurrency,
  formatMonth,
  formatMonths,
  formatPercent,
  previousMonthStart,
} from '@/lib/utils'
import { toDerivedRow } from '@/lib/metrics/types'

export const instant = false

export default async function CompanyDashboard(props: PageProps<'/company'>) {
  await requireFounder() // gate only; the queries below are scoped by RLS
  const supabase = await createClient()

  const { orgs, org } = await resolveFounderOrg(orgParam(await props.searchParams))

  if (!org) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm text-fg-muted">
            Your account is not linked to a company yet. Email partners@wehventures.com and
            they will connect it.
          </p>
        </CardBody>
      </Card>
    )
  }

  const { data: full } = await supabase
    .from('organizations')
    .select('*')
    .eq('id', org.id)
    .single()
  const company = full ?? org
  const orgQuery = orgs.length > 1 ? `?org=${encodeURIComponent(org.slug)}` : ''

  const { data: derivedRaw } = await supabase
    .from('mis_derived')
    .select('*')
    .eq('org_id', org.id)
    .order('period_month', { ascending: true })

  const all = (derivedRaw ?? []).map(toDerivedRow)
  const approved = all.filter((r) => r.status === 'approved')
  const pending = all.filter((r) => r.status !== 'approved')
  const latest = approved.at(-1) ?? null

  const lastMonth = previousMonthStart()
  const hasLastMonth = all.some((r) => r.period_month === lastMonth)

  return (
    <>
      {orgs.length > 1 ? (
        <div className="mb-3 flex justify-end">
          <CompanyPicker orgs={orgs} current={org.slug} />
        </div>
      ) : null}

      <PageHeader
        title={company.name}
        subtitle={
          <span className="flex items-center gap-2">
            <Badge tone="accent">{BUSINESS_MODEL_LABELS[company.business_model]}</Badge>
            <span className="text-sm text-fg-muted">
              {latest ? `Last approved ${formatMonth(latest.period_month)}` : 'No approved months yet'}
            </span>
          </span>
        }
        action={
          <Link href={`/company/submit${orgQuery}`}>
            <Button size="sm">Submit this month</Button>
          </Link>
        }
      />

      {!hasLastMonth ? (
        <Card className="mb-5 border-warn/40 bg-warn-soft">
          <CardBody className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="text-sm text-warn">
              {formatMonth(lastMonth)} has not been submitted yet.
            </p>
            <Link href={`/company/submit${orgQuery}`}>
              <Button size="sm" variant="secondary">
                Upload it now
              </Button>
            </Link>
          </CardBody>
        </Card>
      ) : null}

      {pending.length ? (
        <Card className="mb-5">
          <CardBody className="py-3">
            <p className="text-sm text-fg-muted">
              {pending.length === 1 ? 'One month is' : `${pending.length} months are`} with WEH
              for review:{' '}
              <span className="text-fg">
                {pending.map((p) => formatMonth(p.period_month)).join(', ')}
              </span>
            </p>
          </CardBody>
        </Card>
      ) : null}

      {latest ? (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatTile
              label="Net revenue"
              value={formatCurrency(latest.revenue_net)}
              foot={<Delta value={latest.revenue_mom} />}
            />
            <StatTile label="CM1" value={formatPercent(latest.cm1_pct)} />
            <StatTile
              label="CM2"
              value={formatPercent(latest.cm2_pct)}
              tone={latest.cm2_pct !== null && latest.cm2_pct < 0 ? 'bad' : undefined}
            />
            <StatTile
              label={latest.net_burn !== null && latest.net_burn <= 0 ? 'Cash generated' : 'Net burn'}
              value={
                latest.net_burn !== null && latest.net_burn <= 0
                  ? `+${formatCurrency(-latest.net_burn)}`
                  : formatCurrency(latest.net_burn)
              }
              tone={latest.net_burn !== null && latest.net_burn <= 0 ? 'good' : undefined}
            />
            <StatTile
              label="Runway"
              value={latest.runway_months === null ? '—' : formatMonths(latest.runway_months)}
              tone={
                latest.runway_months !== null && latest.runway_months < 6 ? 'bad' : undefined
              }
            />
          </div>

          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Net revenue" subtitle="Approved months" />
              <CardBody>
                <RevenueTrend data={approved as unknown as MonthRow[]} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Margins" subtitle="CM1 and CM2 as a share of net revenue" />
              <CardBody>
                <MarginTrend data={approved as unknown as MonthRow[]} />
              </CardBody>
            </Card>
          </div>

          <MonthlyTable rows={approved} />
        </>
      ) : (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="mb-4 text-sm text-fg-muted">
              Nothing approved yet. Submit a month and it will appear here once WEH has
              reviewed it.
            </p>
            <Link href={`/company/submit${orgQuery}`}>
              <Button size="sm">Submit MIS</Button>
            </Link>
          </CardBody>
        </Card>
      )}
    </>
  )
}
