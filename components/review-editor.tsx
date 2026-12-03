'use client'

import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { approvePeriod, reopenPeriod, saveMetrics, type ReviewState } from '@/app/actions/review'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn, formatCurrency } from '@/lib/utils'

const initial: ReviewState = {}

export type EditableMetric = {
  key: string
  label: string
  unit: string
  description: string | null
  isCore: boolean
  value: number | null
  confidence: number | null
  sourcePage: number | null
  sourceQuote: string | null
  edited: boolean
}

function SaveButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="secondary" size="sm" disabled={pending}>
      {pending ? 'Saving…' : 'Save corrections'}
    </Button>
  )
}

function ReopenButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="secondary" size="sm" disabled={pending}>
      {pending ? 'Reopening…' : 'Reopen this month'}
    </Button>
  )
}

function ApproveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="sm" disabled={pending || disabled}>
      {pending ? 'Approving…' : 'Approve month'}
    </Button>
  )
}

export function ReviewEditor({
  periodId,
  metrics,
  canApprove,
  alreadyApproved,
}: {
  periodId: string
  metrics: EditableMetric[]
  canApprove: boolean
  alreadyApproved: boolean
}) {
  const [saveState, saveAction] = useActionState(saveMetrics, initial)
  const [approveState, approveAction] = useActionState(approvePeriod, initial)
  const [reopenState, reopenAction] = useActionState(reopenPeriod, initial)

  const lowConfidence = metrics.filter(
    (m) => m.confidence !== null && m.confidence < 0.7 && m.value !== null,
  ).length
  const missingRevenue = !metrics.some((m) => m.key === 'revenue_net' && m.value !== null)

  return (
    <div className="space-y-3">
      <form action={saveAction} className="space-y-3">
        <input type="hidden" name="period_id" value={periodId} />

        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
                  Metric
                </th>
                <th className="w-44 px-3 py-2 text-right text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
                  Value
                </th>
                <th className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
                  Where it came from
                </th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => {
                const low = m.confidence !== null && m.confidence < 0.7
                return (
                  <tr
                    key={m.key}
                    className={cn(
                      'border-b border-border last:border-0',
                      low && m.value !== null ? 'bg-warn-soft/40' : undefined,
                    )}
                  >
                    <td className="px-3 py-2 align-top">
                      <label htmlFor={`m-${m.key}`} className="text-xs font-medium text-fg">
                        {m.label}
                      </label>
                      {m.isCore ? (
                        <span className="ml-1.5 text-[10px] text-fg-subtle">core</span>
                      ) : null}
                      {m.description ? (
                        <p className="mt-0.5 max-w-sm text-[11px] leading-snug text-fg-subtle">
                          {m.description}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <input
                        id={`m-${m.key}`}
                        name={`metric:${m.key}`}
                        defaultValue={m.value ?? ''}
                        inputMode="decimal"
                        placeholder="—"
                        className="tnum h-8 w-full rounded border border-border-strong bg-surface
                                   px-2 text-right text-sm text-fg placeholder:text-fg-subtle"
                      />
                      {m.unit === 'currency' && m.value !== null ? (
                        <p className="tnum mt-0.5 text-right text-[11px] text-fg-subtle">
                          {formatCurrency(m.value)}
                        </p>
                      ) : null}
                      {m.unit === 'percent' ? (
                        <p className="mt-0.5 text-right text-[11px] text-fg-subtle">percent</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 align-top">
                      {m.edited ? (
                        <Badge tone="accent">Entered by a reviewer</Badge>
                      ) : m.value === null ? (
                        <span className="text-[11px] text-fg-subtle">Not found in the document</span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            {low ? (
                              <Badge tone="warn">Low confidence</Badge>
                            ) : (
                              <Badge tone="neutral">
                                {m.confidence !== null
                                  ? `${Math.round(m.confidence * 100)}% confident`
                                  : 'Manual'}
                              </Badge>
                            )}
                            {m.sourcePage !== null ? (
                              <span className="text-[11px] text-fg-subtle">
                                page {m.sourcePage}
                              </span>
                            ) : null}
                          </div>
                          {m.sourceQuote ? (
                            <p className="max-w-md text-[11px] italic leading-snug text-fg-muted">
                              “{m.sourceQuote}”
                            </p>
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-fg-muted">
            {lowConfidence
              ? `${lowConfidence} ${lowConfidence === 1 ? 'figure needs' : 'figures need'} a second look.`
              : 'Edit any figure that does not match the document.'}
          </p>
          <div className="ml-auto">
            <SaveButton />
          </div>
        </div>
      </form>

      {saveState.error ? (
        <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
          {saveState.error}
        </p>
      ) : null}
      {saveState.ok ? (
        <p role="status" className="rounded-md bg-good-soft px-3 py-2 text-xs text-good">
          Corrections saved.
        </p>
      ) : null}
      {approveState.error ? (
        <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
          {approveState.error}
        </p>
      ) : null}

      {canApprove && !alreadyApproved ? (
        <form
          action={approveAction}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2.5"
        >
          <input type="hidden" name="period_id" value={periodId} />
          <p className="text-xs text-fg-muted">
            {missingRevenue
              ? 'Net revenue is missing — every margin depends on it, so this cannot be approved yet.'
              : 'Approving adds this month to portfolio analytics.'}
          </p>
          <div className="ml-auto">
            <ApproveButton disabled={missingRevenue} />
          </div>
        </form>
      ) : alreadyApproved ? (
        <form
          action={reopenAction}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2.5"
        >
          <input type="hidden" name="period_id" value={periodId} />
          <p className="text-xs text-good">
            Approved and counted in portfolio analytics.
          </p>
          <p className="basis-full text-[11px] text-fg-subtle">
            Reopening pulls this month back out of the analytics until it is approved
            again. The figures are kept — use it when a company restates something.
          </p>
          <div className="ml-auto">
            <ReopenButton />
          </div>
        </form>
      ) : null}

      {reopenState.error ? (
        <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
          {reopenState.error}
        </p>
      ) : null}
    </div>
  )
}
