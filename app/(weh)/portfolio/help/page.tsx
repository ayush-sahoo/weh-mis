import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody } from '@/components/ui/card'

export const instant = false

const TONE = { new: 'warn', in_progress: 'accent', resolved: 'good', declined: 'neutral' } as const
const URGENCY = { high: 'bad', normal: 'neutral', low: 'neutral' } as const

export default async function HelpInboxPage() {
  const supabase = await createClient()
  const { data: requests } = await supabase
    .from('help_requests')
    .select('*, organizations(name, slug)')
    .order('created_at', { ascending: false })

  const rows = requests ?? []
  const open = rows.filter((r) => r.status === 'new' || r.status === 'in_progress')

  return (
    <>
      <PageHeader
        title="Founder requests"
        subtitle={`${open.length} open · ${rows.length} in total`}
      />

      {!rows.length ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm text-fg-muted">No requests yet.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const org = Array.isArray(r.organizations) ? r.organizations[0] : r.organizations
            return (
              <Link
                key={r.id}
                href={`/portfolio/help/${r.id}`}
                className="block rounded-lg border border-border bg-surface px-4 py-3 transition-colors hover:bg-surface-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">{r.subject}</p>
                    <p className="mt-0.5 text-xs text-fg-muted">
                      {org?.name ?? '—'}
                      {r.target_name ? ` · wants to reach ${r.target_name}` : ''}
                      {r.target_company ? ` at ${r.target_company}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {r.urgency === 'high' ? <Badge tone="bad">Urgent</Badge> : null}
                    <Badge tone={TONE[r.status as keyof typeof TONE] ?? 'neutral'}>
                      {String(r.status).replace('_', ' ')}
                    </Badge>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </>
  )
}
