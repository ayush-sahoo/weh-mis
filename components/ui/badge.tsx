import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'accent'

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-muted border-border',
  good: 'bg-good-soft text-good border-transparent',
  warn: 'bg-warn-soft text-warn border-transparent',
  bad: 'bg-bad-soft text-bad border-transparent',
  accent: 'bg-accent-soft text-accent-strong border-transparent',
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode
  tone?: Tone
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Growth / margin delta, coloured by direction with the sign shown. */
export function Delta({
  value,
  higherIsBetter = true,
  decimals = 1,
}: {
  value: number | null | undefined
  higherIsBetter?: boolean
  decimals?: number
}) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className="text-fg-subtle">—</span>
  }
  const positive = value > 0
  const neutral = Math.abs(value) < 0.05
  const good = higherIsBetter ? positive : !positive
  const color = neutral ? 'text-fg-muted' : good ? 'text-good' : 'text-bad'
  return (
    <span className={cn('tnum font-medium', color)}>
      {positive ? '+' : ''}
      {value.toFixed(decimals)}%
    </span>
  )
}
