import { createClient } from '@/lib/supabase/server'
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

export default async function HistoryPage() {
  const supabase = await createClient()

  const { data: periods } = await supabase
    .from('mis_periods')
    .select('id, period_month, status, created_at, approved_at, documents(file_name, kind)')
    .order('period_month', { ascending: false })

  const rows = periods ?? []

  return (
    <>
      <PageHeader
        title="Submission history"
        subtitle="Every month you have sent, and where it stands."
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
