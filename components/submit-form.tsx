'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import Link from 'next/link'
import { ingestBrief, ingestDocument, type IngestState } from '@/app/actions/ingest'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { cn, formatMonth, previousMonthStart } from '@/lib/utils'

const initial: IngestState = {}

function Submitting({ idle }: { idle: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Reading the document…' : idle}
    </Button>
  )
}

const inputClass =
  'h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-fg ' +
  'placeholder:text-fg-subtle'

export function SubmitForm({ orgId, orgSlug }: { orgId: string; orgSlug?: string }) {
  const q = orgSlug ? `?org=${encodeURIComponent(orgSlug)}` : ''
  const [mode, setMode] = useState<'file' | 'brief'>('file')
  const [fileState, fileAction] = useActionState(ingestDocument, initial)
  const [briefState, briefAction] = useActionState(ingestBrief, initial)

  const state = mode === 'file' ? fileState : briefState
  const defaultMonth = previousMonthStart().slice(0, 7)

  if (state.periodId) {
    return (
      <Card>
        <CardBody className="py-10 text-center">
          <p className="text-sm font-medium text-good">Document read.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">
            The figures are staged for review. Nothing enters the portfolio analytics until
            WEH has checked them against your document.
          </p>
          {state.warnings?.length ? (
            <ul className="mx-auto mt-4 max-w-md space-y-1 rounded-md bg-warn-soft px-3 py-2 text-left text-xs text-warn">
              {state.warnings.map((w, i) => (
                <li key={i}>· {w}</li>
              ))}
            </ul>
          ) : null}
          <div className="mt-5 flex justify-center gap-2">
            <Link href={`/company/history${q}#${state.periodId}`}>
              <Button size="sm">Check the figures</Button>
            </Link>
            <Link href={`/company/history${q}`}>
              <Button size="sm" variant="secondary">
                Back to history
              </Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader
        title="Submit monthly MIS"
        subtitle="Upload the file you already produce — a PDF, an Excel sheet, or just paste the numbers."
      />
      <CardBody className="space-y-4">
        <div className="flex gap-1 rounded-md border border-border bg-surface-2 p-0.5">
          {(['file', 'brief'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={cn(
                'flex-1 rounded px-3 py-1.5 text-[13px] transition-colors',
                mode === m
                  ? 'bg-surface font-medium text-fg shadow-sm'
                  : 'text-fg-muted hover:text-fg',
              )}
            >
              {m === 'file' ? 'Upload a file' : 'Paste an update'}
            </button>
          ))}
        </div>

        {mode === 'file' ? (
          <form action={fileAction} className="space-y-3">
            <input type="hidden" name="org_id" value={orgId} />
            <div>
              <label htmlFor="period_month" className="mb-1.5 block text-xs font-medium text-fg-muted">
                Reporting month
              </label>
              <input
                id="period_month"
                name="period_month"
                type="month"
                defaultValue={defaultMonth}
                className={inputClass}
              />
              <p className="mt-1 text-[11px] text-fg-subtle">
                If the document states its own month, that wins.
              </p>
            </div>
            <div>
              <label htmlFor="file" className="mb-1.5 block text-xs font-medium text-fg-muted">
                Document
              </label>
              <input
                id="file"
                name="file"
                type="file"
                required
                accept=".pdf,.xlsx,.xls,.csv,.txt"
                className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm
                           file:mr-3 file:rounded file:border-0 file:bg-surface-2 file:px-2.5
                           file:py-1 file:text-xs file:text-fg-muted"
              />
              <p className="mt-1 text-[11px] text-fg-subtle">
                PDF, Excel or CSV, up to 30 MB.
              </p>
            </div>
            <Submitting idle="Upload and read" />
          </form>
        ) : (
          <form action={briefAction} className="space-y-3">
            <input type="hidden" name="org_id" value={orgId} />
            <div>
              <label htmlFor="period_month_b" className="mb-1.5 block text-xs font-medium text-fg-muted">
                Reporting month
              </label>
              <input
                id="period_month_b"
                name="period_month"
                type="month"
                defaultValue={defaultMonth}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="brief" className="mb-1.5 block text-xs font-medium text-fg-muted">
                Your update
              </label>
              <textarea
                id="brief"
                name="brief"
                rows={8}
                required
                placeholder={`${formatMonth(previousMonthStart())}: revenue ₹82L, COGS ₹31L, shipping ₹9L, marketing ₹22L, salaries ₹19L, other opex ₹5L. Closing cash ₹2.4Cr. 11,400 orders, 27 people.`}
                className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm
                           text-fg placeholder:text-fg-subtle"
              />
              <p className="mt-1 text-[11px] text-fg-subtle">
                Plain prose is fine. State a unit (lakh, crore) wherever you use one.
              </p>
            </div>
            <Submitting idle="Read my update" />
          </form>
        )}

        {state.error ? (
          <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
            {state.error}
          </p>
        ) : null}
      </CardBody>
    </Card>
  )
}
