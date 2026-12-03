import { describe, expect, it } from 'vitest'
import {
  formatBurn,
  formatCurrency,
  formatMonth,
  formatMonths,
  formatNumber,
  formatPercent,
  formatSigned,
  isCashPositive,
  monthStart,
  previousMonthStart,
} from './utils'

describe('formatCurrency', () => {
  it('switches to lakh and crore at the Indian conventional boundaries', () => {
    expect(formatCurrency(99_999)).toBe('₹99,999')
    expect(formatCurrency(100_000)).toBe('₹1.0 L')
    expect(formatCurrency(9_999_999)).toBe('₹100.0 L')
    expect(formatCurrency(10_000_000)).toBe('₹1.00 Cr')
  })

  it('reads real portfolio figures the way the fund quotes them', () => {
    expect(formatCurrency(539_135_857.7)).toBe('₹53.91 Cr') // Jar, Sept 2026 revenue
    expect(formatCurrency(4_700_000)).toBe('₹47.0 L') // Magma, Mar 2026 EBITDA
  })

  it('keeps zero and small amounts exact rather than rounding them to a unit', () => {
    expect(formatCurrency(0)).toBe('₹0')
    expect(formatCurrency(59_437)).toBe('₹59,437') // Hectar's EBITDA is this small
  })

  it('carries the sign outside the symbol', () => {
    expect(formatCurrency(-13_473_000)).toBe('-₹1.35 Cr')
  })

  it('shows an em dash for anything missing, never a zero', () => {
    // A company that has not reported must not read as having reported nothing.
    expect(formatCurrency(null)).toBe('—')
    expect(formatCurrency(undefined)).toBe('—')
    expect(formatCurrency(Number.NaN)).toBe('—')
  })

  it('drops the lakh/crore convention for non-INR and for compact: false', () => {
    expect(formatCurrency(10_000_000, { currency: 'USD' })).toBe('$1,00,00,000')
    expect(formatCurrency(10_000_000, { compact: false })).toBe('₹1,00,00,000')
  })
})

describe('formatSigned', () => {
  it('puts the direction in front, because that is the point of the column', () => {
    expect(formatSigned(171_740_852.8)).toBe('+₹17.17 Cr') // Jar EBITDA
    expect(formatSigned(-13_473_000)).toBe('−₹1.35 Cr') // Animall EBITDA
  })

  it('uses a true minus sign, not a hyphen, so it lines up in a numeric column', () => {
    expect(formatSigned(-13_473_000).startsWith('−')).toBe(true)
    expect(formatSigned(-13_473_000).startsWith('-')).toBe(false)
  })

  it('treats zero as neither gain nor loss but prints it as flat', () => {
    expect(formatSigned(0)).toBe('+₹0')
  })

  it('passes missing values through as an em dash', () => {
    expect(formatSigned(null)).toBe('—')
    expect(formatSigned(undefined)).toBe('—')
    expect(formatSigned(Number.NaN)).toBe('—')
  })
})

describe('isCashPositive', () => {
  it('is true only when burn is zero or less', () => {
    expect(isCashPositive(-171_740_852.8)).toBe(true) // Jar generates cash
    expect(isCashPositive(0)).toBe(true)
    expect(isCashPositive(13_473_000)).toBe(false) // Animall burns
  })

  it('is false when burn is unknown, so an unreported month is never called profitable', () => {
    expect(isCashPositive(null)).toBe(false)
    expect(isCashPositive(undefined)).toBe(false)
    expect(isCashPositive(Number.NaN)).toBe(false)
  })
})

describe('formatBurn', () => {
  it('shows the amount made, not a minus sign, when a company generates cash', () => {
    // The whole point of the column: "how much" is the question being asked,
    // and a negative under a heading called "burn" means the opposite of what
    // it looks like.
    expect(formatBurn(-171_740_852.8)).toBe('+₹17.17 Cr')
  })

  it('shows a burning company as a plain positive cost', () => {
    expect(formatBurn(13_473_000)).toBe('₹1.35 Cr')
    expect(formatBurn(13_473_000).includes('+')).toBe(false)
  })

  it('never renders a burning company as cash generated', () => {
    // Animall reported revenue, EBITDA and cash but no cost lines, and the old
    // derivation returned minus its revenue — so the portal showed it
    // generating ₹2.54 Cr in a month it lost ₹1.35 Cr. The arithmetic fix is in
    // supabase/tests/derived_metrics.test.sql; this guards the display half.
    for (const burning of [1, 13_473_000, 57_800_000]) {
      expect(formatBurn(burning).startsWith('+')).toBe(false)
      expect(isCashPositive(burning)).toBe(false)
    }
  })

  it('leaves an unknown burn blank rather than guessing a direction', () => {
    expect(formatBurn(null)).toBe('—')
    expect(formatBurn(undefined)).toBe('—')
  })
})

describe('formatPercent', () => {
  it('renders one decimal by default and keeps the sign of a loss', () => {
    expect(formatPercent(31.9)).toBe('31.9%')
    expect(formatPercent(-32.6)).toBe('-32.6%')
  })

  it('only adds a plus when explicitly asked, and never to zero', () => {
    expect(formatPercent(8.8, { sign: true })).toBe('+8.8%')
    expect(formatPercent(0, { sign: true })).toBe('0.0%')
    expect(formatPercent(-5.5, { sign: true })).toBe('-5.5%')
  })

  it('honours a decimals override', () => {
    expect(formatPercent(57.34, { decimals: 2 })).toBe('57.34%')
    expect(formatPercent(57.34, { decimals: 0 })).toBe('57%')
  })

  it('distinguishes a missing margin from a zero margin', () => {
    expect(formatPercent(null)).toBe('—')
    expect(formatPercent(0)).toBe('0.0%')
  })
})

describe('formatNumber and formatMonths', () => {
  it('groups counts the Indian way', () => {
    expect(formatNumber(1_234_567)).toBe('12,34,567')
  })

  it('labels runway in months to one decimal', () => {
    expect(formatMonths(33.7)).toBe('33.7 mo')
    expect(formatMonths(null)).toBe('—')
  })
})

describe('formatMonth', () => {
  it('reads a stored first-of-month without shifting timezone', () => {
    // The DB stores period_month as a date. Parsing it as local time would put
    // anyone west of UTC in the previous month, silently mislabelling a year of
    // reporting.
    expect(formatMonth('2026-11-01')).toBe('Nov 2026')
    expect(formatMonth('2026-01-01')).toBe('Jan 2026')
    expect(formatMonth('2026-12-01')).toBe('Dec 2026')
  })

  it('handles the months en-IN abbreviates unusually', () => {
    expect(formatMonth('2026-09-01')).toBe('Sept 2026')
  })

  it('returns an em dash for a company that has never reported', () => {
    expect(formatMonth(null)).toBe('—')
    expect(formatMonth('')).toBe('—')
  })
})

describe('monthStart and previousMonthStart', () => {
  it('normalises any day to the first of its month', () => {
    expect(monthStart(new Date('2026-03-31T23:30:00Z'))).toBe('2026-03-01')
    expect(monthStart(new Date('2026-03-01T00:00:00Z'))).toBe('2026-03-01')
  })

  it('zero-pads single-digit months so the string sorts and matches the DB', () => {
    expect(monthStart(new Date('2026-07-15T00:00:00Z'))).toBe('2026-07-01')
  })

  it('steps back across a year boundary', () => {
    // The reporting-freshness nudge asks for "last month"; in January that is
    // December of the previous year, not month zero.
    expect(previousMonthStart(new Date('2026-01-15T00:00:00Z'))).toBe('2025-12-01')
    expect(previousMonthStart(new Date('2026-03-10T00:00:00Z'))).toBe('2026-02-01')
  })
})
