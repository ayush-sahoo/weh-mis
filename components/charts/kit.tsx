'use client'

import type { ReactNode } from 'react'
import { formatCurrency, formatMonth, formatNumber, formatPercent } from '@/lib/utils'

export const SERIES = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
] as const

/** Axis / grid styling. Recessive by design: the data is the ink. */
export const axisProps = {
  tick: { fill: 'var(--fg-subtle)', fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: 'var(--border)' },
  stroke: 'var(--border)',
} as const

export const gridProps = {
  stroke: 'var(--border)',
  strokeDasharray: '2 4',
  vertical: false,
} as const

/** Crosshair for line/area charts. */
export const cursorProps = {
  stroke: 'var(--border-strong)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
} as const

export type ValueKind = 'currency' | 'percent' | 'count' | 'months'

export function formatByKind(value: number | null | undefined, kind: ValueKind): string {
  if (value === null || value === undefined) return '—'
  switch (kind) {
    case 'currency':
      return formatCurrency(value)
    case 'percent':
      return formatPercent(value)
    case 'months':
      return `${value.toFixed(1)} mo`
    default:
      return formatNumber(value)
  }
}

type TooltipPayload = {
  name?: string
  value?: number
  color?: string
  dataKey?: string | number
}

/**
 * Shared tooltip. Values and labels wear text tokens; the swatch beside them
 * carries series identity, so colour is never the only channel.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  kind = 'currency',
  labelIsMonth = true,
}: {
  active?: boolean
  payload?: TooltipPayload[]
  label?: string | number
  kind?: ValueKind
  labelIsMonth?: boolean
}) {
  if (!active || !payload?.length) return null

  return (
    <div className="rounded-md border border-border bg-surface px-2.5 py-2 shadow-lg">
      <p className="mb-1.5 text-[11px] font-medium text-fg-muted">
        {labelIsMonth ? formatMonth(String(label)) : String(label)}
      </p>
      <div className="space-y-1">
        {payload.map((p, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span
              aria-hidden
              className="h-2 w-2 shrink-0 rounded-sm"
              style={{ background: p.color }}
            />
            <span className="text-fg-muted">{p.name}</span>
            <span className="tnum ml-auto pl-3 font-medium text-fg">
              {formatByKind(p.value, kind)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ChartFrame({
  children,
  height = 240,
}: {
  children: ReactNode
  height?: number
}) {
  return (
    <div style={{ height }} className="w-full">
      {children}
    </div>
  )
}

export function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-[240px] items-center justify-center rounded-md border border-dashed border-border">
      <p className="text-xs text-fg-subtle">{message}</p>
    </div>
  )
}

/** Compact y-axis labels: ₹ in lakh/crore without the symbol repeating. */
export function compactAxisTick(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 10_000_000) return `${(value / 10_000_000).toFixed(1)}Cr`
  if (abs >= 100_000) return `${(value / 100_000).toFixed(0)}L`
  if (abs >= 1_000) return `${(value / 1_000).toFixed(0)}k`
  return String(value)
}
