import { createClient } from '@/lib/supabase/server'
import { orgParam, resolveFounderOrg } from '@/lib/founder-org'
import { CompanyPicker } from '@/components/company-picker'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { HelpRequestForm } from '@/components/help-request-form'

export const instant = false

const TONE = {
  new: 'warn',
  in_progress: 'accent',
  resolved: 'good',
  declined: 'neutral',
} as const

export default async function FounderHelpPage(props: PageProps<'/company/help'>) {
  const supabase = await createClient()
  const { orgs, org } = await resolveFounderOrg(orgParam(await props.searchParams))

  // Internal notes live in help_request_notes, which founders cannot read, so
  // the base table is safe for them. Columns are listed rather than selected
  // with * so a future internal column cannot leak here by accident.
  const requestQuery = supabase
    .from('help_requests')
    .select('id, org_id, type, subject, context, urgency, status, shared_with_founder, created_at')
    .order('created_at', { ascending: false })
  if (org) requestQuery.eq('org_id', org.id)
  const { data: requests } = await requestQuery

  return (
    <>
      {orgs.length > 1 && org ? (
        <div className="mb-3 flex justify-end">
          <CompanyPicker orgs={orgs} current={org.slug} />
        </div>
      ) : null}

      <PageHeader
        title="Help from WEH"
        subtitle="Ask for an introduction, help hiring, or a view on something."
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        {org ? (
          <HelpRequestForm orgId={org.id} />
        ) : (
          <Card>
            <CardBody className="py-10 text-center text-sm text-fg-muted">
              Your account is not linked to a company yet.
            </CardBody>
          </Card>
        )}

        <Card className="h-fit">
          <CardHeader title="Your requests" subtitle={`${requests?.length ?? 0} in total`} />
          <CardBody className="space-y-3">
            {!requests?.length ? (
              <p className="py-4 text-center text-xs text-fg-subtle">Nothing yet.</p>
            ) : (
              requests.map((r) => (
                <div key={r.id} className="rounded-md border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-fg">{r.subject}</p>
                    <Badge tone={TONE[r.status as keyof typeof TONE] ?? 'neutral'}>
                      {String(r.status).replace('_', ' ')}
                    </Badge>
                  </div>
                  {r.shared_with_founder ? (
                    <p className="mt-2 rounded bg-good-soft px-2 py-1.5 text-[11px] leading-snug text-good">
                      {r.shared_with_founder}
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </>
  )
}
