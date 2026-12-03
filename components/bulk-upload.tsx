'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ingestDocumentFile } from '@/app/actions/ingest'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { cn, formatMonth, previousMonthStart } from '@/lib/utils'

export type OrgOption = { id: string; name: string; slug: string }

type Row = {
  key: string
  file: File
  orgId: string
  month: string
  status: 'ready' | 'running' | 'done' | 'error' | 'skipped'
  message?: string
  warnings?: string[]
  periodId?: string
}

/**
 * Guess the company from the filename so a drop of thirty files does not mean
 * thirty dropdowns. Matches the longest company name contained in the name,
 * so "Chaiwala Co Nov-26.xlsx" beats a shorter accidental match.
 */
function guessOrg(fileName: string, orgs: OrgOption[]): string {
  const haystack = fileName.toLowerCase().replace(/[_\-.]+/g, ' ')
  let best = ''
  let bestLen = 0
  for (const o of orgs) {
    for (const candidate of [o.name.toLowerCase(), o.slug.replace(/-/g, ' ')]) {
      if (candidate.length > bestLen && haystack.includes(candidate)) {
        best = o.id
        bestLen = candidate.length
      }
    }
  }
  return best
}

/** Pull a YYYY-MM out of the filename if one is there. */
function guessMonth(fileName: string): string {
  const iso = /(20\d{2})[-_ ]?(0[1-9]|1[0-2])/.exec(fileName)
  if (iso) return `${iso[1]}-${iso[2]}`

  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const named = new RegExp(`(${months.join('|')})[a-z]*[-_ ]?(\\d{2,4})`, 'i').exec(fileName)
  if (named) {
    const m = String(months.indexOf(named[1].toLowerCase()) + 1).padStart(2, '0')
    const yRaw = named[2]
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw
    return `${y}-${m}`
  }
  return previousMonthStart().slice(0, 7)
}

/** A small CSV is not "0 KB". */
function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

const STATUS_TONE = {
  ready: 'neutral',
  running: 'warn',
  done: 'good',
  error: 'bad',
  skipped: 'neutral',
} as const

export function BulkUpload({ orgs }: { orgs: OrgOption[] }) {
  const [rows, setRows] = useState<Row[]>([])
  const [running, setRunning] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const counts = useMemo(() => {
    const by = (s: Row['status']) => rows.filter((r) => r.status === s).length
    return { done: by('done'), error: by('error'), ready: by('ready'), total: rows.length }
  }, [rows])

  function addFiles(files: FileList | null) {
    if (!files?.length) return
    const next: Row[] = Array.from(files).map((file, i) => ({
      key: `${file.name}-${file.size}-${Date.now()}-${i}`,
      file,
      orgId: guessOrg(file.name, orgs),
      month: guessMonth(file.name),
      status: 'ready',
    }))
    setRows((prev) => [...prev, ...next])
  }

  function patch(key: string, change: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...change } : r)))
  }

  async function run() {
    setRunning(true)
    // Sequential on purpose: one request per file to stay under the body
    // limit, and it keeps model spend predictable rather than firing thirty
    // extractions at once.
    for (const row of rows) {
      if (row.status === 'done') continue
      if (!row.orgId) {
        patch(row.key, { status: 'skipped', message: 'No company selected.' })
        continue
      }

      patch(row.key, { status: 'running', message: undefined })

      const fd = new FormData()
      fd.set('file', row.file)
      fd.set('org_id', row.orgId)
      fd.set('period_month', row.month)

      try {
        const result = await ingestDocumentFile(fd)
        if (result.error) {
          patch(row.key, { status: 'error', message: result.error })
        } else {
          patch(row.key, {
            status: 'done',
            periodId: result.periodId,
            warnings: result.warnings,
            message: 'Read and staged for review.',
          })
        }
      } catch (e) {
        patch(row.key, {
          status: 'error',
          message: e instanceof Error ? e.message : 'Upload failed.',
        })
      }
    }
    setRunning(false)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Upload a batch"
          subtitle="Drop in a month's worth of MIS. Company and month are guessed from each filename — correct any that are wrong before running."
        />
        <CardBody className="space-y-3">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              addFiles(e.dataTransfer.files)
            }}
            className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-center"
          >
            <p className="text-sm text-fg-muted">Drag files here, or</p>
            <div className="mt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => inputRef.current?.click()}
              >
                Choose files
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.xlsx,.xls,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <p className="mt-2 text-[11px] text-fg-subtle">
              PDF, Excel or CSV. Each file is sent on its own, so a large batch is fine.
            </p>
          </div>

          {rows.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={run} disabled={running || !rows.some((r) => r.status !== 'done')}>
                {running ? 'Reading…' : `Read ${rows.filter((r) => r.status !== 'done').length} file(s)`}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={running}
                onClick={() => setRows([])}
              >
                Clear
              </Button>
              <span className="ml-auto text-xs text-fg-muted">
                {counts.done} read · {counts.error} failed · {counts.ready} waiting
              </span>
            </div>
          ) : null}
        </CardBody>
      </Card>

      {rows.length ? (
        <Card className="overflow-hidden">
          <CardHeader title="Files" subtitle={`${rows.length} in this batch`} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">File</th>
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Company</th>
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Month</th>
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-b border-border last:border-0 align-top">
                    <td className="max-w-[220px] px-3 py-2.5">
                      <p className="truncate text-xs text-fg" title={r.file.name}>
                        {r.file.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-fg-subtle">
                        {formatSize(r.file.size)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={r.orgId}
                        disabled={running || r.status === 'done'}
                        onChange={(e) => patch(r.key, { orgId: e.target.value })}
                        className={cn(
                          'h-8 w-full min-w-[150px] rounded border bg-surface px-2 text-xs',
                          r.orgId ? 'border-border-strong' : 'border-bad',
                        )}
                      >
                        <option value="">Select company…</option>
                        {orgs.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="month"
                        value={r.month}
                        disabled={running || r.status === 'done'}
                        onChange={(e) => patch(r.key, { month: e.target.value })}
                        className="h-8 rounded border border-border-strong bg-surface px-2 text-xs"
                      />
                      <p className="mt-0.5 text-[11px] text-fg-subtle">
                        {formatMonth(`${r.month}-01`)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={STATUS_TONE[r.status]}>
                        {r.status === 'running' ? 'reading…' : r.status}
                      </Badge>
                      {r.message ? (
                        <p
                          className={cn(
                            'mt-1 max-w-sm text-[11px] leading-snug',
                            r.status === 'error' ? 'text-bad' : 'text-fg-muted',
                          )}
                        >
                          {r.message}
                        </p>
                      ) : null}
                      {r.warnings?.length ? (
                        <ul className="mt-1 max-w-sm space-y-0.5">
                          {r.warnings.slice(0, 2).map((w, i) => (
                            <li key={i} className="text-[11px] leading-snug text-warn">
                              · {w}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {r.periodId ? (
                        <Link
                          href={`/portfolio/review/${r.periodId}`}
                          className="mt-1 inline-block text-[11px] font-medium text-accent-strong hover:underline"
                        >
                          Check the figures →
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {counts.done ? (
        <Card>
          <CardBody className="flex flex-wrap items-center gap-3 py-3">
            <p className="text-sm text-fg-muted">
              {counts.done} month{counts.done === 1 ? '' : 's'} read and waiting on review.
              Nothing counts in portfolio analytics until approved.
            </p>
            <Link href="/portfolio/review" className="ml-auto">
              <Button size="sm">Go to review queue</Button>
            </Link>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}
