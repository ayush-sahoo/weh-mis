import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { BUSINESS_MODEL_LABELS, formatCurrency, formatMonth, formatNumber, formatPercent } from '@/lib/utils'
import { num } from '@/lib/metrics/types'

type Definition = {
  key: string
  label: string
  unit: string
  description: string | null
  display_order: number
}

type MetricRow = {
  metric_key: string
  value: unknown
  mis_periods: { period_month: string } | { period_month: string }[] | null
}

function periodOf(r: MetricRow): string | null {
  const p = r.mis_periods
  if (!p) return null
  return Array.isArray(p) ? (p[0]?.period_month ?? null) : p.period_month
}

function fmt(value: number | null, unit: string): string {
  if (value === null) return '—'
  if (unit === 'currency') return formatCurrency(value)
  if (unit === 'percent') return formatPercent(value)
  return formatNumber(value)
}

/**
 * The block that makes a single schema work across business models: a lender
 * shows AUM and GNPA where a D2C brand shows repeat rate and CAC.
 */
export function ModelMetrics({
  model,
  definitions,
  rows,
}: {
  model: string
  definitions: Definition[]
  rows: MetricRow[]
}) {
  const defs = definitions.filter((d) => !['cm1', 'cm2'].includes(d.key))
  if (!defs.length) return null

  const months = [...new Set(rows.map(periodOf).filter((m): m is string => !!m))]
    .sort()
    .slice(-6)
  if (!months.length) return null

  const lookup = new Map<string, number | null>()
  for (const r of rows) {
    const m = periodOf(r)
    if (m) lookup.set(`${r.metric_key}|${m}`, num(r.value))
  }

  const present = defs.filter((d) => months.some((m) => lookup.get(`${d.key}|${m}`) != null))
  if (!present.length) return null

  return (
    <Card className="mb-4 overflow-hidden">
      <CardHeader
        title={`${BUSINESS_MODEL_LABELS[model] ?? model} metrics`}
        subtitle="Reported alongside the universal core, specific to this business model"
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
                Metric
              </th>
              {months.map((m) => (
                <th
                  key={m}
                  className="px-3 py-2 text-right text-[11px] font-medium whitespace-nowrap text-fg-subtle"
                >
                  {formatMonth(m).replace(' 20', " '")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {present.map((d) => (
              <tr key={d.key} className="border-b border-border last:border-0">
                <th scope="row" className="px-3 py-1.5 text-left font-normal">
                  <span className="text-xs text-fg">{d.label}</span>
                  {d.description ? (
                    <span className="mt-0.5 block text-[11px] text-fg-subtle">
                      {d.description}
                    </span>
                  ) : null}
                </th>
                {months.map((m) => (
                  <td key={m} className="tnum px-3 py-1.5 text-right whitespace-nowrap text-fg-muted">
                    {fmt(lookup.get(`${d.key}|${m}`) ?? null, d.unit)}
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
