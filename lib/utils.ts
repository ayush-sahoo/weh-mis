import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const CRORE = 10_000_000
const LAKH = 100_000

/**
 * Indian-convention currency. A fund in Mumbai reads ₹1.77 Cr, not ₹17,677,927.
 */
export function formatCurrency(
  value: number | null | undefined,
  opts: { currency?: string; compact?: boolean } = {},
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const { currency = 'INR', compact = true } = opts
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : ''
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)

  if (!compact || currency !== 'INR') {
    return `${sign}${symbol}${abs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
  }
  if (abs >= CRORE) return `${sign}${symbol}${(abs / CRORE).toFixed(2)} Cr`
  if (abs >= LAKH) return `${sign}${symbol}${(abs / LAKH).toFixed(1)} L`
  return `${sign}${symbol}${abs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export function formatPercent(
  value: number | null | undefined,
  opts: { decimals?: number; sign?: boolean } = {},
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const { decimals = 1, sign = false } = opts
  const prefix = sign && value > 0 ? '+' : ''
  return `${prefix}${value.toFixed(decimals)}%`
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return value.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

export function formatMonths(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${value.toFixed(1)} mo`
}

/** '2026-11-01' -> 'Nov 2026' without tripping over timezones. */
export function formatMonth(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1, 1))
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** First of the month, as the DB stores it. */
export function monthStart(d: Date = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
}

export function previousMonthStart(d: Date = new Date()): string {
  const prev = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1))
  return monthStart(prev)
}

export const BUSINESS_MODEL_LABELS: Record<string, string> = {
  d2c: 'D2C',
  saas: 'SaaS',
  marketplace: 'Marketplace',
  lending: 'Lending',
  other: 'Other',
}

export const FRESHNESS_LABELS: Record<string, string> = {
  current: 'Up to date',
  late: 'One month late',
  stale: 'Overdue',
  never: 'Never reported',
}
