import { createClient } from '@/lib/supabase/server'
import { orgParam, resolveFounderOrg } from '@/lib/founder-org'
import { CompanyPicker } from '@/components/company-picker'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody } from '@/components/ui/card'
import { formatMonth } from '@/lib/utils'

export const instant = false

const TONE = {
  approved: 'good',
  needs_review: 'warn',
  extracted: 'warn',
  draft: 'neutral',
} as const

const EXPLAIN: Record<string, string> = {
  approved: 'Checked by WEH and counted in portfolio analytics.',
  needs_review: 'With WEH for review.',
  extracted: 'Read from your document, waiting on review.',
  draft: 'Started but not submitted.',
}

export default async function HistoryPage(props: PageProps<'/company/history'>) {
  const supabase = await createClient()
  const { orgs, org } = await resolveFounderOrg(orgParam(await props.searchParams))

  // Scoped to the selected company — RLS alone would return every company this
  // founder belongs to, silently mixing two histories into one list.
  const query = supabase
    .from('mis_periods')
    .select('id, period_month, status, created_at, approved_at, documents(file_name, kind)')
    .order('period_month', { ascending: false })
  if (org) query.eq('org_id', org.id)
  const { data: periods } = await query

  const rows = periods ?? []

  return (
    <>
      {orgs.length > 1 && org ? (
        <div className="mb-3 flex justify-end">
          <CompanyPicker orgs={orgs} current={org.slug} />
        </div>
      ) : null}

      <PageHeader
        title="Submission history"
        subtitle={
          orgs.length > 1 && org
            ? `Every month sent for ${org.name}, and where it stands.`
            : 'Every month you have sent, and where it stands.'
        }
      />

      {!rows.length ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm text-fg-muted">Nothing submitted yet.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Month</th>
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Source</th>
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Status</th>
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">What that means</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const doc = Array.isArray(p.documents) ? p.documents[0] : p.documents
                return (
                  <tr key={p.id} id={p.id} className="border-b border-border last:border-0">
                    <td className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {formatMonth(p.period_month)}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-fg-muted">
                      {doc?.file_name ?? 'Entered by WEH'}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={TONE[p.status as keyof typeof TONE] ?? 'neutral'}>
                        {String(p.status).replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-fg-muted">
                      {EXPLAIN[p.status] ?? ''}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
