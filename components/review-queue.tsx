'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { approveCompanyBacklog, type ReviewState } from '@/app/actions/review'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatMonth } from '@/lib/utils'

const STATUS_TONE = {
  needs_review: 'warn',
  extracted: 'warn',
  draft: 'neutral',
  approved: 'good',
} as const

export type QueueRow = {
  id: string
  periodMonth: string
  status: string
  source: string | null
  flagged: boolean
}

export type QueueGroup = {
  orgId: string
  name: string
  slug: string
  rows: QueueRow[]
  /** Where these figures came from — the same note stored on the period. */
  provenance: string | null
  flagged: boolean
}

const initial: ReviewState = {}

function ApproveAllButton({ count }: { count: number }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="sm" variant="secondary" disabled={pending}>
      {pending ? 'Approving…' : `Approve all ${count}`}
    </Button>
  )
}

function CompanyGroup({ group }: { group: QueueGroup }) {
  const [open, setOpen] = useState(false)
  const [state, action] = useActionState(approveCompanyBacklog, initial)

  const months = group.rows.map((r) => r.periodMonth).sort()
  const span =
    months.length > 1
      ? `${formatMonth(months[0])} – ${formatMonth(months[months.length - 1])}`
      : formatMonth(months[0])

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={open}
        >
          <span
            aria-hidden
            className="inline-block w-3 shrink-0 text-center text-xs text-fg-subtle"
          >
            {open ? '−' : '+'}
          </span>
          <span className="truncate text-sm font-medium">{group.name}</span>
          <span className="shrink-0 text-xs text-fg-muted">
            {group.rows.length} {group.rows.length === 1 ? 'month' : 'months'} · {span}
          </span>
          {group.flagged ? <Badge tone="bad">needs a look</Badge> : null}
        </button>

        <form action={action} className="shrink-0">
          <input type="hidden" name="org_id" value={group.orgId} />
          <ApproveAllButton count={group.rows.length} />
        </form>
      </div>

      {state.error ? (
        <p className="border-t border-border bg-bad-soft px-3 py-2 text-xs text-bad">
          {state.error}
        </p>
      ) : null}

      {open ? (
        <div className="border-t border-border">
          {group.provenance ? (
            <pre className="whitespace-pre-wrap border-b border-border bg-surface-2 px-3 py-2 font-mono text-[11px] leading-relaxed text-fg-muted">
              {group.provenance}
            </pre>
          ) : null}

          <table className="w-full text-sm">
            <tbody>
              {group.rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2 whitespace-nowrap text-fg-muted">
                    {formatMonth(r.periodMonth)}
                  </td>
                  <td className="px-3 py-2 text-xs text-fg-muted">
                    {r.source ?? 'Entered manually'}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={STATUS_TONE[r.status as keyof typeof STATUS_TONE] ?? 'neutral'}>
                      {String(r.status).replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link
                      href={`/portfolio/review/${r.id}`}
                      className="text-xs font-medium text-accent-strong hover:underline"
                    >
                      Review →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}

export function ReviewQueue({ groups }: { groups: QueueGroup[] }) {
  return (
    <div className="space-y-2">
      {groups.map((g) => (
        <CompanyGroup key={g.orgId} group={g} />
      ))}
    </div>
  )
}
