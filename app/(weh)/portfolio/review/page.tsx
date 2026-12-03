import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Card, CardBody } from '@/components/ui/card'
import { ReviewQueue, type QueueGroup } from '@/components/review-queue'

export const instant = false

export default async function ReviewQueuePage() {
  const supabase = await createClient()

  const { data: periods } = await supabase
    .from('mis_periods')
    .select(
      'id, org_id, period_month, status, notes, created_at, organizations(name, slug), documents(file_name, kind, status, error)',
    )
    .neq('status', 'approved')
    .order('period_month', { ascending: false })

  const { data: failed } = await supabase
    .from('documents')
    .select('id, file_name, error, created_at, organizations(name)')
    .eq('status', 'failed')
    .order('created_at', { ascending: false })
    .limit(10)

  const rows = periods ?? []

  // One group per company. A backfill lands hundreds of months at once, so the
  // queue is only readable company by company — and that is also the unit a
  // reviewer actually decides on, since a company's months share one source file.
  const byOrg = new Map<string, QueueGroup>()
  for (const p of rows) {
    const org = Array.isArray(p.organizations) ? p.organizations[0] : p.organizations
    const doc = Array.isArray(p.documents) ? p.documents[0] : p.documents
    const notes = (p.notes as string | null) ?? null
    const flagged = Boolean(notes?.includes('REVIEW FLAG'))

    let group = byOrg.get(p.org_id as string)
    if (!group) {
      group = {
        orgId: p.org_id as string,
        name: org?.name ?? '—',
        slug: org?.slug ?? '',
        rows: [],
        provenance: notes,
        flagged: false,
      }
      byOrg.set(p.org_id as string, group)
    }
    group.rows.push({
      id: p.id as string,
      periodMonth: p.period_month as string,
      status: p.status as string,
      source: doc?.file_name ?? null,
      flagged,
    })
    if (flagged) group.flagged = true
  }

  const groups = [...byOrg.values()].sort((a, b) => b.rows.length - a.rows.length)
  const total = rows.length

  return (
    <>
      <PageHeader
        title="Review queue"
        subtitle="Figures read from documents. Nothing here counts in portfolio analytics until it is approved."
      />

      {!groups.length ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm text-fg-muted">Nothing waiting. Every submitted month is approved.</p>
          </CardBody>
        </Card>
      ) : (
        <>
          <p className="mb-3 text-xs text-fg-muted">
            {total} {total === 1 ? 'month' : 'months'} waiting across {groups.length}{' '}
            {groups.length === 1 ? 'company' : 'companies'}. Open a company to see where its
            figures came from and check them month by month, or approve its history in one go.
          </p>
          <ReviewQueue groups={groups} />
        </>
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
