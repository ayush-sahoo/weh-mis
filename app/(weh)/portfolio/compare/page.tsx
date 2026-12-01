import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { CohortChart, type CohortPoint } from '@/components/charts/cohort-chart'
import { BUSINESS_MODEL_LABELS, formatPercent } from '@/lib/utils'
import { median, toDerivedRow } from '@/lib/metrics/types'

export const instant = false

export default async function ComparePage() {
  const supabase = await createClient()

  const [{ data: orgsRaw }, { data: derivedRaw }] = await Promise.all([
    supabase.from('organizations').select('id, name, slug, business_model, status'),
    supabase
      .from('mis_derived')
      .select('org_id, period_month, revenue_net, cm2_pct, status')
      .eq('status', 'approved')
      .order('period_month', { ascending: true }),
  ])

  const orgs = (orgsRaw ?? []).filter((o) => o.status === 'active')
  const rows = (derivedRaw ?? []).map(toDerivedRow)

  const byOrg = new Map<string, typeof rows>()
  for (const r of rows) {
    const list = byOrg.get(r.org_id) ?? []
    list.push(r)
    byOrg.set(r.org_id, list)
  }

  const maxLen = Math.max(0, ...[...byOrg.values()].map((v) => v.length))

  // Index each company's revenue to 100 at its own first reported month, so
  // very different sizes share one axis without a second y-scale.
  const indexed: CohortPoint[] = []
  const cm2Points: CohortPoint[] = []
  for (let i = 0; i < maxLen; i++) {
    const idxPoint: CohortPoint = { month: i }
    const cmPoint: CohortPoint = { month: i }
    for (const o of orgs) {
      const series = byOrg.get(o.id)
      if (!series?.length) continue
      const base = series[0]?.revenue_net
      const now = series[i]?.revenue_net
      idxPoint[o.slug] = base && base > 0 && now != null ? Math.round((now / base) * 100) : null
      cmPoint[o.slug] = series[i]?.cm2_pct ?? null
    }
    indexed.push(idxPoint)
    cm2Points.push(cmPoint)
  }

  const companies = orgs
    .filter((o) => byOrg.get(o.id)?.length)
    .map((o) => ({ key: o.slug, name: o.name }))

  const byModel = new Map<string, number[]>()
  for (const o of orgs) {
    const latest = byOrg.get(o.id)?.at(-1)
    if (latest?.cm2_pct == null) continue
    const list = byModel.get(o.business_model) ?? []
    list.push(latest.cm2_pct)
    byModel.set(o.business_model, list)
  }

  return (
    <>
      <PageHeader
        title="Compare"
        subtitle="Companies of very different size, put on one honest axis."
      />

      <Card className="mb-4">
        <CardHeader
          title="Revenue growth, indexed"
          subtitle="Each company starts at 100 in its own first approved month"
        />
        <CardBody>
          <CohortChart
            data={indexed}
            companies={companies}
            valueKind="currency"
            label="Months since first approved report · 100 = that company's starting revenue"
          />
        </CardBody>
      </Card>

      <Card className="mb-4">
        <CardHeader title="CM2 over time" subtitle="Contribution after customer acquisition" />
        <CardBody>
          <CohortChart
            data={cm2Points}
            companies={companies}
            valueKind="percent"
            label="Months since first approved report"
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Median CM2 by business model" subtitle="Latest approved month" />
        <CardBody>
          <table className="w-full text-sm">
            <tbody>
              {[...byModel.entries()].map(([model, values]) => (
                <tr key={model} className="border-b border-border last:border-0">
                  <td className="py-2 text-xs text-fg-muted">
                    {BUSINESS_MODEL_LABELS[model] ?? model}
                    <span className="ml-1.5 text-fg-subtle">
                      ({values.length} {values.length === 1 ? 'company' : 'companies'})
                    </span>
                  </td>
                  <td className="tnum py-2 text-right font-medium">
                    {formatPercent(median(values))}
                  </td>
                </tr>
              ))}
              {!byModel.size ? (
                <tr>
                  <td className="py-6 text-center text-xs text-fg-subtle">
                    No approved months yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </>
  )
}
