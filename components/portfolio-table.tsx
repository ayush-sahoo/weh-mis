'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Badge, Delta } from '@/components/ui/badge'
import { Sparkline, type MonthRow } from '@/components/charts/company-charts'
import {
  BUSINESS_MODEL_LABELS,
  FRESHNESS_LABELS,
  cn,
  formatCurrency,
  formatMonth,
  formatMonths,
  formatPercent,
} from '@/lib/utils'
import type { Freshness, PortfolioRow } from '@/lib/metrics/types'

type SortKey =
  | 'name'
  | 'revenue_net'
  | 'revenue_mom'
  | 'cm1_pct'
  | 'cm2_pct'
  | 'ebitda'
  | 'ebitda_pct'
  | 'burn_3m_avg'
  | 'runway_months'

const FRESHNESS_TONE: Record<Freshness, 'good' | 'warn' | 'bad' | 'neutral'> = {
  current: 'good',
  late: 'warn',
  stale: 'bad',
  never: 'neutral',
}

const MODELS = ['all', 'd2c', 'saas', 'marketplace', 'lending', 'other'] as const

export function PortfolioTable({
  rows,
  spark,
}: {
  rows: PortfolioRow[]
  spark: Record<string, Pick<MonthRow, 'period_month' | 'revenue_net'>[]>
}) {
  const [model, setModel] = useState<(typeof MODELS)[number]>('all')
  const [showExited, setShowExited] = useState(false)
  const [sort, setSort] = useState<SortKey>('revenue_net')
  const [desc, setDesc] = useState(true)
  // EBITDA reads two ways: the rupee figure for size, the margin for quality.
  // Neither is the obvious default, so the column carries both behind a toggle.
  const [ebitdaAs, setEbitdaAs] = useState<'amount' | 'percent'>('amount')

  const visible = useMemo(() => {
    const filtered = rows.filter(
      (r) =>
        (model === 'all' || r.business_model === model) &&
        (showExited || r.org_status === 'active'),
    )
    return [...filtered].sort((a, b) => {
      if (sort === 'name') {
        return desc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)
      }
      const av = a[sort] as number | null
      const bv = b[sort] as number | null
      // Companies with no approved data always sort last, whichever direction.
      if (av === null && bv === null) return 0
      if (av === null) return 1
      if (bv === null) return -1
      return desc ? bv - av : av - bv
    })
  }, [rows, model, showExited, sort, desc])

  function toggleSort(key: SortKey) {
    if (sort === key) setDesc((d) => !d)
    else {
      setSort(key)
      setDesc(key !== 'name')
    }
  }

  return (
    <div className="space-y-3">
      {/* Filters in one row above the data. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-md border border-border bg-surface p-0.5">
          {MODELS.map((m) => (
            <button
              key={m}
              onClick={() => setModel(m)}
              aria-pressed={model === m}
              className={cn(
                'rounded px-2 py-1 text-[12px] transition-colors',
                model === m
                  ? 'bg-accent-soft font-medium text-accent-strong'
                  : 'text-fg-muted hover:text-fg',
              )}
            >
              {m === 'all' ? 'All models' : BUSINESS_MODEL_LABELS[m]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-fg-muted">
          <input
            type="checkbox"
            checked={showExited}
            onChange={(e) => setShowExited(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          Include exited
        </label>
        <div className="ml-auto flex items-center gap-2">
          <div
            className="flex items-center gap-1 rounded-md border border-border bg-surface p-0.5"
            role="group"
            aria-label="Show EBITDA as"
          >
            <span className="px-1.5 text-[11px] text-fg-subtle">EBITDA</span>
            {(['amount', 'percent'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => {
                  setEbitdaAs(mode)
                  // Keep the column you are reading as the one you sorted by.
                  if (sort === 'ebitda' || sort === 'ebitda_pct') {
                    setSort(mode === 'amount' ? 'ebitda' : 'ebitda_pct')
                  }
                }}
                aria-pressed={ebitdaAs === mode}
                className={cn(
                  'rounded px-2 py-1 text-[12px] transition-colors',
                  ebitdaAs === mode
                    ? 'bg-accent-soft font-medium text-accent-strong'
                    : 'text-fg-muted hover:text-fg',
                )}
              >
                {mode === 'amount' ? '₹' : '%'}
              </button>
            ))}
          </div>
          <span className="text-xs text-fg-subtle">
            {visible.length} of {rows.length}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full min-w-[1040px] text-sm">
          <caption className="sr-only">
            Portfolio companies with latest approved monthly metrics
          </caption>
          <thead>
            <tr className="border-b border-border text-left">
              <Th onClick={() => toggleSort('name')} active={sort === 'name'} desc={desc}>
                Company
              </Th>
              <Th>Latest</Th>
              <Th align="right" onClick={() => toggleSort('revenue_net')} active={sort === 'revenue_net'} desc={desc}>
                Revenue
              </Th>
              <Th>Trend</Th>
              <Th align="right" onClick={() => toggleSort('revenue_mom')} active={sort === 'revenue_mom'} desc={desc}>
                MoM
              </Th>
              <Th align="right" onClick={() => toggleSort('cm1_pct')} active={sort === 'cm1_pct'} desc={desc}>
                CM1
              </Th>
              <Th align="right" onClick={() => toggleSort('cm2_pct')} active={sort === 'cm2_pct'} desc={desc}>
                CM2
              </Th>
              <Th
                align="right"
                onClick={() => toggleSort(ebitdaAs === 'amount' ? 'ebitda' : 'ebitda_pct')}
                active={sort === 'ebitda' || sort === 'ebitda_pct'}
                desc={desc}
              >
                EBITDA
              </Th>
              <Th
                align="right"
                onClick={() => toggleSort('burn_3m_avg')}
                active={sort === 'burn_3m_avg'}
                desc={desc}
                title="Average of the last three months — the figure runway is worked out from"
              >
                Burn 3mo
              </Th>
              <Th align="right" onClick={() => toggleSort('runway_months')} active={sort === 'runway_months'} desc={desc}>
                Runway
              </Th>
              <Th>Reporting</Th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={r.org_id}
                className="border-b border-border last:border-0 hover:bg-surface-2"
              >
                <td className="px-3 py-2.5">
                  <Link
                    href={`/portfolio/${r.slug}`}
                    className="font-medium text-fg hover:text-accent-strong hover:underline"
                  >
                    {r.name}
                  </Link>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="text-[11px] text-fg-subtle">
                      {BUSINESS_MODEL_LABELS[r.business_model]}
                    </span>
                    {r.sector ? (
                      <span className="text-[11px] text-fg-subtle">· {r.sector}</span>
                    ) : null}
                    {r.org_status !== 'active' ? (
                      <Badge tone="neutral">{r.org_status.replace('_', ' ')}</Badge>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs text-fg-muted whitespace-nowrap">
                  {formatMonth(r.period_month)}
                </td>
                <td className="tnum px-3 py-2.5 text-right font-medium whitespace-nowrap">
                  {formatCurrency(r.revenue_net)}
                </td>
                <td className="px-3 py-2.5">
                  <Sparkline data={(spark[r.org_id] ?? []) as MonthRow[]} />
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  <Delta value={r.revenue_mom} />
                </td>
                <td className="tnum px-3 py-2.5 text-right whitespace-nowrap">
                  {formatPercent(r.cm1_pct)}
                </td>
                <td className="tnum px-3 py-2.5 text-right whitespace-nowrap">
                  <span
                    className={cn(
                      r.cm2_pct !== null && r.cm2_pct < 0 ? 'text-bad' : 'text-fg',
                    )}
                  >
                    {formatPercent(r.cm2_pct)}
                  </span>
                </td>
                <td className="tnum px-3 py-2.5 text-right whitespace-nowrap">
                  {(ebitdaAs === 'amount' ? r.ebitda : r.ebitda_pct) === null ? (
                    '—'
                  ) : (
                    <span className={cn((r.ebitda ?? 0) < 0 ? 'text-bad' : 'text-good')}>
                      {ebitdaAs === 'amount'
                        ? `${r.ebitda! < 0 ? '−' : '+'}${formatCurrency(Math.abs(r.ebitda!))}`
                        : formatPercent(r.ebitda_pct)}
                    </span>
                  )}
                </td>
                {/* The trailing average, not this month's burn: that is now
                    the EBITDA column negated, and two columns carrying the
                    same figure with opposite signs tell you nothing twice.
                    This is also the number runway is divided by. */}
                <td className="tnum px-3 py-2.5 text-right whitespace-nowrap">
                  {r.burn_3m_avg === null ? (
                    '—'
                  ) : r.burn_3m_avg <= 0 ? (
                    <span className="text-good" title="Generating cash over the last three months">
                      +{formatCurrency(-r.burn_3m_avg)}
                    </span>
                  ) : (
                    formatCurrency(r.burn_3m_avg)
                  )}
                </td>
                <td className="tnum px-3 py-2.5 text-right whitespace-nowrap">
                  {r.runway_months === null ? (
                    <span className="text-fg-subtle">—</span>
                  ) : (
                    <span
                      className={cn(
                        r.runway_months < 6
                          ? 'font-medium text-bad'
                          : r.runway_months < 9
                            ? 'text-warn'
                            : 'text-fg',
                      )}
                    >
                      {formatMonths(r.runway_months)}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <Badge tone={FRESHNESS_TONE[r.reporting_freshness]}>
                    {FRESHNESS_LABELS[r.reporting_freshness]}
                  </Badge>
                </td>
              </tr>
            ))}
            {!visible.length ? (
              <tr>
                <td colSpan={10} className="px-3 py-10 text-center text-sm text-fg-subtle">
                  No companies match these filters.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Th({
  children,
  align = 'left',
  onClick,
  active,
  desc,
  title,
}: {
  children?: React.ReactNode
  align?: 'left' | 'right'
  onClick?: () => void
  active?: boolean
  desc?: boolean
  title?: string
}) {
  const base = cn(
    'px-3 py-2 text-[11px] font-medium uppercase tracking-wide whitespace-nowrap',
    align === 'right' ? 'text-right' : 'text-left',
    active ? 'text-fg' : 'text-fg-subtle',
  )
  if (!onClick) return <th className={base} title={title}>{children}</th>
  return (
    <th
      className={base}
      title={title}
      aria-sort={active ? (desc ? 'descending' : 'ascending') : 'none'}
    >
      <button
        onClick={onClick}
        className="inline-flex items-center gap-1 uppercase hover:text-fg"
      >
        {children}
        <span aria-hidden className={cn('text-[9px]', active ? 'opacity-100' : 'opacity-0')}>
          {desc ? '▼' : '▲'}
        </span>
      </button>
    </th>
  )
}
