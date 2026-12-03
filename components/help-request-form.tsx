'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { createHelpRequest, type HelpState } from '@/app/actions/help'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const initial: HelpState = {}

const TYPES = [
  { value: 'intro', label: 'Introduction', hint: 'You want to reach a specific person.' },
  { value: 'hiring', label: 'Hiring', hint: 'A role you are trying to fill.' },
  { value: 'question', label: 'Question', hint: 'Advice, a view, or a question for the team.' },
  { value: 'other', label: 'Other', hint: 'Anything else.' },
] as const

const inputClass =
  'h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-fg ' +
  'placeholder:text-fg-subtle'

function SubmitBtn() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Sending…' : 'Send to WEH'}
    </Button>
  )
}

export function HelpRequestForm({ orgId }: { orgId: string }) {
  const [type, setType] = useState<string>('intro')
  const [state, action] = useActionState(createHelpRequest, initial)

  if (state.ok) {
    return (
      <Card>
        <CardBody className="py-10 text-center">
          <p className="text-sm font-medium text-good">Request sent.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">{state.notice}</p>
        </CardBody>
      </Card>
    )
  }

  const wantsPerson = type === 'intro' || type === 'hiring'

  return (
    <Card>
      <CardHeader
        title="Ask WEH for help"
        subtitle="Introductions, hiring, or anything you want a view on."
      />
      <CardBody>
        <form action={action} className="space-y-4">
          <input type="hidden" name="org_id" value={orgId} />
          <input type="hidden" name="type" value={type} />

          <div>
            <span className="mb-1.5 block text-xs font-medium text-fg-muted">
              What do you need?
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setType(t.value)}
                  aria-pressed={type === t.value}
                  className={cn(
                    'rounded-md border px-2.5 py-2 text-left text-[13px] transition-colors',
                    type === t.value
                      ? 'border-accent bg-accent-soft font-medium text-accent-strong'
                      : 'border-border text-fg-muted hover:border-border-strong hover:text-fg',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-fg-subtle">
              {TYPES.find((t) => t.value === type)?.hint}
            </p>
          </div>

          <div>
            <label htmlFor="subject" className="mb-1.5 block text-xs font-medium text-fg-muted">
              Subject
            </label>
            <input
              id="subject"
              name="subject"
              required
              placeholder="Intro to a category lead at a large quick-commerce player"
              className={inputClass}
            />
          </div>

          {wantsPerson ? (
            <fieldset className="space-y-3 rounded-md border border-border p-3">
              <legend className="px-1 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
                Who you want to reach
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="target_name" className="mb-1.5 block text-xs text-fg-muted">
                    Name
                  </label>
                  <input id="target_name" name="target_name" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="target_company" className="mb-1.5 block text-xs text-fg-muted">
                    Company
                  </label>
                  <input id="target_company" name="target_company" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="target_title" className="mb-1.5 block text-xs text-fg-muted">
                    Role
                  </label>
                  <input id="target_title" name="target_title" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="target_linkedin_url" className="mb-1.5 block text-xs text-fg-muted">
                    LinkedIn URL
                  </label>
                  <input
                    id="target_linkedin_url"
                    name="target_linkedin_url"
                    type="url"
                    placeholder="https://linkedin.com/in/…"
                    className={inputClass}
                  />
                </div>
              </div>
              <p className="text-[11px] text-fg-subtle">
                A LinkedIn URL gives WEH the best chance of finding the right person.
              </p>
            </fieldset>
          ) : null}

          <div>
            <label htmlFor="context" className="mb-1.5 block text-xs font-medium text-fg-muted">
              Context
            </label>
            <textarea
              id="context"
              name="context"
              rows={5}
              placeholder="What you are trying to do, and why this person or question matters now."
              className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm
                         text-fg placeholder:text-fg-subtle"
            />
          </div>

          <div>
            <label htmlFor="urgency" className="mb-1.5 block text-xs font-medium text-fg-muted">
              Urgency
            </label>
            <select id="urgency" name="urgency" defaultValue="normal" className={inputClass}>
              <option value="low">Whenever</option>
              <option value="normal">This week</option>
              <option value="high">Urgent</option>
            </select>
          </div>

          <SubmitBtn />

          {state.error ? (
            <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
              {state.error}
            </p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  )
}
