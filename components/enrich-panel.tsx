'use client'

import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { enrichContact, resolveHelpRequest, type HelpState } from '@/app/actions/help'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'

const initial: HelpState = {}

export type EnrichmentView = {
  id: string
  status: string
  requestedPhone: boolean
  email: string | null
  personalEmails: string[]
  phone: string | null
  creditsEstimated: number
  creditsCharged: number | null
  error: string | null
  person: {
    name?: string | null
    title?: string | null
    company?: string | null
    linkedinUrl?: string | null
    city?: string | null
    country?: string | null
  } | null
  createdAt: string
}

function LookupButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="sm" variant="secondary" disabled={pending}>
      {pending ? 'Looking up…' : label}
    </Button>
  )
}

function RecheckButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="sm" variant="secondary" disabled={pending}>
      {pending ? 'Asking Apollo again…' : 'Re-check for phone — up to 9 credits'}
    </Button>
  )
}

function SaveButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="sm" disabled={pending}>
      {pending ? 'Saving…' : 'Update request'}
    </Button>
  )
}

export function EnrichPanel({
  requestId,
  hasTarget,
  results,
  creditsUsed,
  creditCap,
  providerConfigured,
}: {
  requestId: string
  hasTarget: boolean
  results: EnrichmentView[]
  creditsUsed: number
  creditCap: number
  providerConfigured: boolean
}) {
  const [state, action] = useActionState(enrichContact, initial)

  return (
    <Card>
      <CardHeader
        title="Contact lookup"
        subtitle={`Apollo · ${creditsUsed} of ${creditCap} credits used this month`}
      />
      <CardBody className="space-y-3">
        {!hasTarget ? (
          <p className="text-xs text-fg-subtle">
            This request does not name a person, so there is nothing to look up.
          </p>
        ) : !providerConfigured ? (
          <p className="rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">
            APOLLO_API_KEY is not set. Add it from Apollo → Settings → Integrations → API Keys
            and this will start working.
          </p>
        ) : (
          <>
            {/* Cost is stated before it is spent, and never charged automatically. */}
            <div className="flex flex-wrap gap-2">
              <form action={action}>
                <input type="hidden" name="request_id" value={requestId} />
                <input type="hidden" name="with_phone" value="no" />
                <LookupButton label="Find email — 1 credit" />
              </form>
              <form action={action}>
                <input type="hidden" name="request_id" value={requestId} />
                <input type="hidden" name="with_phone" value="yes" />
                <LookupButton label="Find email + mobile — 9 credits" />
              </form>
            </div>
            <p className="text-[11px] text-fg-subtle">
              Mobile numbers arrive separately from Apollo and appear here a moment later.
            </p>
          </>
        )}

        {state.error ? (
          <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
            {state.error}
          </p>
        ) : null}
        {state.notice ? (
          <p role="status" className="rounded-md bg-good-soft px-3 py-2 text-xs text-good">
            {state.notice}
          </p>
        ) : null}

        {results.map((r) => (
          <div key={r.id} className="rounded-md border border-border p-3">
            <div className="mb-2 flex items-center gap-2">
              <Badge
                tone={
                  r.status === 'complete'
                    ? 'good'
                    : r.status === 'failed'
                      ? 'bad'
                      : r.status === 'not_found'
                        ? 'neutral'
                        : 'warn'
                }
              >
                {r.status.replace('_', ' ')}
              </Badge>
              <span className="text-[11px] text-fg-subtle">
                {r.creditsCharged ?? r.creditsEstimated} credits
              </span>
            </div>

            {r.person ? (
              <dl className="space-y-1 text-xs">
                <Row label="Name" value={r.person.name} />
                <Row label="Title" value={r.person.title} />
                <Row label="Company" value={r.person.company} />
                <Row label="Location" value={[r.person.city, r.person.country].filter(Boolean).join(', ')} />
                <Row label="Work email" value={r.email} mono />
                {r.personalEmails?.length ? (
                  <Row label="Personal" value={r.personalEmails.join(', ')} mono />
                ) : null}
                <Row
                  label="Mobile"
                  value={r.phone ?? (r.requestedPhone ? 'Waiting on Apollo…' : '—')}
                  mono={Boolean(r.phone)}
                />
              </dl>
            ) : (
              <p className="text-xs text-fg-muted">
                {r.error ?? 'No match found. No credits were charged.'}
              </p>
            )}

            {/* Apollo delivers mobiles out of band, so a callback can be lost in
                transit. Rather than leave the row stuck, offer a way to ask
                again — stating the cost, because it is a fresh lookup. */}
            {r.requestedPhone && !r.phone && r.status !== 'failed' ? (
              <div className="mt-3 border-t border-border pt-2.5">
                <p className="mb-2 text-[11px] leading-snug text-fg-muted">
                  Apollo sends mobile numbers separately and they usually arrive
                  within a minute. If nothing appears, the callback did not reach
                  us and asking again is the only way to recover it.
                </p>
                <form action={action}>
                  <input type="hidden" name="request_id" value={requestId} />
                  <input type="hidden" name="with_phone" value="yes" />
                  <RecheckButton />
                </form>
              </div>
            ) : null}
          </div>
        ))}
      </CardBody>
    </Card>
  )
}

function Row({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return null
  return (
    <div className="flex gap-2">
      <dt className="w-20 shrink-0 text-fg-subtle">{label}</dt>
      <dd className={mono ? 'font-mono text-fg' : 'text-fg'}>{value}</dd>
    </div>
  )
}

export function ResolvePanel({
  requestId,
  status,
  resolutionNote,
  sharedWithFounder,
}: {
  requestId: string
  status: string
  resolutionNote: string | null
  sharedWithFounder: string | null
}) {
  const [state, action] = useActionState(resolveHelpRequest, initial)

  return (
    <Card>
      <CardHeader
        title="Resolve"
        subtitle="Founders see only what you put in the shared box."
      />
      <CardBody>
        <form action={action} className="space-y-3">
          <input type="hidden" name="request_id" value={requestId} />
          <div>
            <label htmlFor="status" className="mb-1.5 block text-xs font-medium text-fg-muted">
              Status
            </label>
            <select
              id="status"
              name="status"
              defaultValue={status}
              className="h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm"
            >
              <option value="new">New</option>
              <option value="in_progress">In progress</option>
              <option value="resolved">Resolved</option>
              <option value="declined">Declined</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="resolution_note"
              className="mb-1.5 block text-xs font-medium text-fg-muted"
            >
              Internal note
            </label>
            <textarea
              id="resolution_note"
              name="resolution_note"
              rows={3}
              defaultValue={resolutionNote ?? ''}
              placeholder="Not shown to the founder."
              className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="shared_with_founder"
              className="mb-1.5 block text-xs font-medium text-fg-muted"
            >
              Share with the founder
            </label>
            <textarea
              id="shared_with_founder"
              name="shared_with_founder"
              rows={3}
              defaultValue={sharedWithFounder ?? ''}
              placeholder="Intro made over email — you are copied."
              className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-fg-subtle">
              Contact details are never passed on automatically. Whatever you write here is
              exactly what they see.
            </p>
          </div>
          <SaveButton />
          {state.error ? (
            <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
              {state.error}
            </p>
          ) : null}
          {state.notice ? (
            <p role="status" className="rounded-md bg-good-soft px-3 py-2 text-xs text-good">
              {state.notice}
            </p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  )
}
