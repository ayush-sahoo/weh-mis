import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody } from '@/components/ui/card'
import { formatMonth } from '@/lib/utils'

export const instant = false

const STATUS_TONE = {
  needs_review: 'warn',
  extracted: 'warn',
  draft: 'neutral',
  approved: 'good',
} as const

export default async function ReviewQueuePage() {
  const supabase = await createClient()

  const { data: periods } = await supabase
    .from('mis_periods')
    .select('id, period_month, status, created_at, organizations(name, slug), documents(file_name, kind, status, error)')
    .neq('status', 'approved')
    .order('period_month', { ascending: false })

  const { data: failed } = await supabase
    .from('documents')
    .select('id, file_name, error, created_at, organizations(name)')
    .eq('status', 'failed')
    .order('created_at', { ascending: false })
    .limit(10)

  const rows = periods ?? []

  return (
    <>
      <PageHeader
        title="Review queue"
        subtitle="Figures read from documents. Nothing here counts in portfolio analytics until it is approved."
      />

      {!rows.length ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm text-fg-muted">Nothing waiting. Every submitted month is approved.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Company</th>
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Month</th>
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Source</th>
                <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const org = Array.isArray(p.organizations) ? p.organizations[0] : p.organizations
                const doc = Array.isArray(p.documents) ? p.documents[0] : p.documents
                return (
                  <tr key={p.id} className="border-b border-border last:border-0 hover:bg-surface-2">
                    <td className="px-3 py-2.5 font-medium">{org?.name ?? '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-fg-muted">
                      {formatMonth(p.period_month)}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-fg-muted">
                      {doc?.file_name ?? 'Entered manually'}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={STATUS_TONE[p.status as keyof typeof STATUS_TONE] ?? 'neutral'}>
                        {String(p.status).replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Link
                        href={`/portfolio/review/${p.id}`}
                        className="text-xs font-medium text-accent-strong hover:underline"
                      >
                        Review →
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {failed?.length ? (
        <Card className="mt-5">
          <CardBody>
            <h2 className="mb-2 text-sm font-semibold">Documents that could not be read</h2>
            <p className="mb-3 text-xs text-fg-muted">
              These stayed in the system with their error rather than disappearing. The file is
              still stored, so the numbers can be keyed in by hand.
            </p>
            <ul className="space-y-2">
              {failed.map((d) => {
                const org = Array.isArray(d.organizations) ? d.organizations[0] : d.organizations
                return (
                  <li key={d.id} className="rounded-md border border-border px-3 py-2">
                    <p className="text-xs font-medium">
                      {org?.name ?? '—'} · {d.file_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-bad">{d.error}</p>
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
