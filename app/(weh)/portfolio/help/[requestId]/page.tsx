import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { EnrichPanel, ResolvePanel, type EnrichmentView } from '@/components/enrich-panel'

export const instant = false

export default async function HelpRequestPage(
  props: PageProps<'/portfolio/help/[requestId]'>,
) {
  const { requestId } = await props.params
  const supabase = await createClient()

  const { data: req } = await supabase
    .from('help_requests')
    .select('*, organizations(name, slug)')
    .eq('id', requestId)
    .maybeSingle()

  if (!req) notFound()
  const org = Array.isArray(req.organizations) ? req.organizations[0] : req.organizations

  const [{ data: resultsRaw }, { data: internalNote }] = await Promise.all([
    supabase
      .from('enrichment_results')
      .select('*')
      .eq('help_request_id', requestId)
      .order('created_at', { ascending: false }),
    supabase
      .from('help_request_notes')
      .select('note')
      .eq('help_request_id', requestId)
      .maybeSingle(),
  ])

  const results: EnrichmentView[] = (resultsRaw ?? []).map((r) => ({
    id: r.id,
    status: r.status,
    requestedPhone: r.requested_phone,
    email: r.email,
    personalEmails: r.personal_emails ?? [],
    phone: r.phone,
    creditsEstimated: r.credits_estimated ?? 0,
    creditsCharged: r.credits_charged,
    error: r.error,
    person: r.person as EnrichmentView['person'],
    createdAt: r.created_at,
  }))

  // Month-to-date spend, for the cap shown on the panel.
  const since = new Date()
  since.setUTCDate(1)
  since.setUTCHours(0, 0, 0, 0)
  const { data: monthSpend } = await supabase
    .from('enrichment_results')
    .select('credits_estimated, credits_charged')
    .gte('created_at', since.toISOString())

  const creditsUsed = (monthSpend ?? []).reduce(
    (s, r) => s + Number(r.credits_charged ?? r.credits_estimated ?? 0),
    0,
  )

  return (
    <>
      <PageHeader
        title={req.subject}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-fg-muted">{org?.name ?? '—'}</span>
            <Badge tone="neutral">{String(req.type)}</Badge>
            {req.urgency === 'high' ? <Badge tone="bad">Urgent</Badge> : null}
          </span>
        }
        action={
          <Link href="/portfolio/help" className="text-xs text-fg-muted hover:text-fg">
            ← All requests
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="The ask" />
            <CardBody className="space-y-3">
              {req.context ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-fg">
                  {req.context}
                </p>
              ) : (
                <p className="text-sm text-fg-subtle">No further context given.</p>
              )}

              {req.target_name || req.target_linkedin_url ? (
                <dl className="space-y-1 rounded-md border border-border p-3 text-xs">
                  {req.target_name ? (
                    <div className="flex gap-2">
                      <dt className="w-20 text-fg-subtle">Person</dt>
                      <dd className="text-fg">{req.target_name}</dd>
                    </div>
                  ) : null}
                  {req.target_title ? (
                    <div className="flex gap-2">
                      <dt className="w-20 text-fg-subtle">Role</dt>
                      <dd className="text-fg">{req.target_title}</dd>
                    </div>
                  ) : null}
                  {req.target_company ? (
                    <div className="flex gap-2">
                      <dt className="w-20 text-fg-subtle">Company</dt>
                      <dd className="text-fg">{req.target_company}</dd>
                    </div>
                  ) : null}
                  {req.target_linkedin_url ? (
                    <div className="flex gap-2">
                      <dt className="w-20 text-fg-subtle">LinkedIn</dt>
                      <dd>
                        <a
                          href={req.target_linkedin_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-accent-strong hover:underline"
                        >
                          {req.target_linkedin_url}
                        </a>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
            </CardBody>
          </Card>

          <ResolvePanel
            requestId={requestId}
            status={req.status}
            resolutionNote={internalNote?.note ?? null}
            sharedWithFounder={req.shared_with_founder}
          />
        </div>

        <EnrichPanel
          requestId={requestId}
          hasTarget={Boolean(req.target_name || req.target_linkedin_url)}
          results={results}
          creditsUsed={creditsUsed}
          creditCap={Number(process.env.APOLLO_MONTHLY_CREDIT_CAP ?? 400)}
          providerConfigured={Boolean(process.env.APOLLO_API_KEY)}
        />
      </div>
    </>
  )
}
