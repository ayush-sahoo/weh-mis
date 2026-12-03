import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { PageHeader, StatTile } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody } from '@/components/ui/card'
import { FRESHNESS_LABELS, formatMonth, previousMonthStart } from '@/lib/utils'
import { toPortfolioRow, type Freshness } from '@/lib/metrics/types'

export const instant = false

const TONE: Record<Freshness, 'good' | 'warn' | 'bad' | 'neutral'> = {
  current: 'good',
  late: 'warn',
  stale: 'bad',
  never: 'neutral',
}

export default async function ReportingPage() {
  const supabase = await createClient()

  const [{ data: latestRaw }, { data: pending }] = await Promise.all([
    supabase.from('portfolio_latest').select('*'),
    supabase
      .from('mis_periods')
      .select('id, period_month, status, organizations(name)')
      .neq('status', 'approved'),
  ])

  const rows = (latestRaw ?? []).map(toPortfolioRow).filter((r) => r.org_status === 'active')
  const lastMonth = previousMonthStart()

  const behind = rows.filter((r) => r.reporting_freshness !== 'current')
  const current = rows.length - behind.length

  return (
    <>
      <PageHeader
        title="Reporting status"
        subtitle={`Who has reported ${formatMonth(lastMonth)}, and who has not.`}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Up to date" value={current} tone="good" />
        <StatTile
          label="Behind"
          value={behind.length}
          tone={behind.length ? 'warn' : undefined}
        />
        <StatTile label="Awaiting review" value={pending?.length ?? 0} />
        <StatTile label="Active companies" value={rows.length} />
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Company</th>
              <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Last approved</th>
              <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Months behind</th>
              <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Status</th>
            </tr>
          </thead>
          <tbody>
            {[...rows]
              .sort((a, b) => (b.months_stale ?? 99) - (a.months_stale ?? 99))
              .map((r) => (
                <tr key={r.org_id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/portfolio/${r.slug}`}
                      className="font-medium hover:text-accent-strong hover:underline"
                    >
                      {r.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-fg-muted">{formatMonth(r.period_month)}</td>
                  <td className="tnum px-3 py-2.5 text-fg-muted">
                    {r.months_stale ?? '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={TONE[r.reporting_freshness]}>
                      {FRESHNESS_LABELS[r.reporting_freshness]}
                    </Badge>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {pending?.length ? (
        <Card className="mt-5">
          <CardBody>
            <h2 className="mb-2 text-sm font-semibold">Submitted, waiting on review</h2>
            <ul className="space-y-1 text-xs text-fg-muted">
              {pending.map((p) => {
                const org = Array.isArray(p.organizations) ? p.organizations[0] : p.organizations
                return (
                  <li key={p.id}>
                    <Link href={`/portfolio/review/${p.id}`} className="hover:text-accent-strong">
                      {org?.name ?? '—'} · {formatMonth(p.period_month)} →
                    </Link>
                  </li>
                )
              })}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </>
  )
}
