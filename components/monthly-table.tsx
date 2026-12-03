import { Card, CardHeader } from '@/components/ui/card'
import { formatCurrency, formatMonth, formatMonths, formatNumber, formatPercent } from '@/lib/utils'
import type { DerivedRow } from '@/lib/metrics/types'

type RowSpec = {
  label: string
  get: (r: DerivedRow) => string
  emphasis?: boolean
  indent?: boolean
}

/** A figure that can go either way, carrying its sign on the front. */
function signed(v: number | null) {
  if (v === null) return '—'
  return `${v < 0 ? '−' : '+'}${formatCurrency(Math.abs(v))}`
}

const ROWS: RowSpec[] = [
  { label: 'Net revenue', get: (r) => formatCurrency(r.revenue_net), emphasis: true },
  { label: 'COGS', get: (r) => formatCurrency(r.cogs), indent: true },
  { label: 'Fulfilment', get: (r) => formatCurrency(r.fulfilment_cost), indent: true },
  { label: 'Packaging', get: (r) => formatCurrency(r.packaging_cost), indent: true },
  { label: 'Payment gateway', get: (r) => formatCurrency(r.payment_gateway_cost), indent: true },
  { label: 'CM1', get: (r) => formatCurrency(r.cm1), emphasis: true },
  { label: 'CM1 %', get: (r) => formatPercent(r.cm1_pct) },
  { label: 'Marketing', get: (r) => formatCurrency(r.marketing_spend), indent: true },
  { label: 'CM2', get: (r) => formatCurrency(r.cm2), emphasis: true },
  { label: 'CM2 %', get: (r) => formatPercent(r.cm2_pct) },
  { label: 'Salaries', get: (r) => formatCurrency(r.salaries), indent: true },
  { label: 'Other opex', get: (r) => formatCurrency(r.other_opex), indent: true },
  { label: 'EBITDA', get: (r) => signed(r.ebitda), emphasis: true },
  { label: 'EBITDA %', get: (r) => formatPercent(r.ebitda_pct) },
  // The trailing average rather than the month's own burn, which is now
  // the EBITDA row negated. This is also the divisor behind the runway
  // row below, so the two can be checked against the cash line.
  {
    label: 'Burn, 3mo avg',
    get: (r) =>
      r.burn_3m_avg === null
        ? '—'
        : r.burn_3m_avg <= 0
          ? signed(-r.burn_3m_avg)
          : formatCurrency(r.burn_3m_avg),
    emphasis: true,
  },
  { label: 'Closing cash', get: (r) => formatCurrency(r.cash_balance) },
  { label: 'Runway', get: (r) => formatMonths(r.runway_months) },
  { label: 'Orders', get: (r) => formatNumber(r.orders) },
  { label: 'AOV', get: (r) => formatCurrency(r.aov) },
  { label: 'Headcount', get: (r) => formatNumber(r.headcount) },
]

/**
 * The numbers behind the charts. Also the accessible fallback the colour
 * validator requires: identity never rests on hue alone.
 */
export function MonthlyTable({ rows }: { rows: DerivedRow[] }) {
  if (!rows.length) return null
  const months = rows.slice(-12)

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Monthly detail"
        subtitle={`${months.length} approved months, most recent last`}
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="sticky left-0 z-10 bg-surface px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
                Metric
              </th>
              {months.map((m) => (
                <th
                  key={m.period_month}
                  className="px-3 py-2 text-right text-[11px] font-medium whitespace-nowrap text-fg-subtle"
                >
                  {formatMonth(m.period_month).replace(' 20', " '")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((spec) => (
              <tr key={spec.label} className="border-b border-border last:border-0">
                <th
                  scope="row"
                  className={[
                    'sticky left-0 z-10 bg-surface px-3 py-1.5 text-left text-xs font-normal whitespace-nowrap',
                    spec.emphasis ? 'font-semibold text-fg' : 'text-fg-muted',
                    spec.indent ? 'pl-6' : '',
                  ].join(' ')}
                >
                  {spec.label}
                </th>
                {months.map((m) => (
                  <td
                    key={m.period_month}
                    className={[
                      'tnum px-3 py-1.5 text-right whitespace-nowrap',
                      spec.emphasis ? 'font-medium text-fg' : 'text-fg-muted',
                    ].join(' ')}
                  >
                    {spec.get(m)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
