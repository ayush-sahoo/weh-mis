import { describe, expect, it } from 'vitest'
import {
  median,
  num,
  toDerivedRow,
  toPortfolioRow,
  type DerivedRow,
  type PortfolioRow,
} from './types'

describe('num', () => {
  it('parses the strings PostgREST sends for numeric columns', () => {
    // Postgres `numeric` crosses the wire as a string to preserve precision.
    // Left alone, sorting is lexicographic and arithmetic concatenates.
    expect(num('539135857.7')).toBe(539135857.7)
    expect(num('-13473000')).toBe(-13473000)
    expect(num('31.9')).toBe(31.9)
  })

  it('keeps a real zero as zero', () => {
    // The trap behind every `value || null`: SustVest's EBITDA rounds to zero,
    // and a zero turned into null reads as "never reported".
    expect(num(0)).toBe(0)
    expect(num('0')).toBe(0)
    expect(num('0.00')).toBe(0)
  })

  it('returns null for absent values', () => {
    expect(num(null)).toBeNull()
    expect(num(undefined)).toBeNull()
    expect(num('')).toBeNull()
  })

  it('returns null rather than NaN for anything unparseable', () => {
    // NaN propagates silently through sums and comparisons; null does not.
    expect(num('not a number')).toBeNull()
    expect(num(Number.NaN)).toBeNull()
    expect(num(Number.POSITIVE_INFINITY)).toBeNull()
    expect(num({})).toBeNull()
  })
})

/**
 * Every column of `portfolio_latest` as PostgREST actually delivers it: text as
 * text, numerics as strings.
 *
 * Typed against `PortfolioRow`, which is the point. Add a column to that type
 * and this fixture stops compiling until it is listed here; list it here and
 * the assertion below fails until it is also added to PORTFOLIO_NUMERIC. A
 * numeric column that misses that list sorts lexicographically — ₹9 L above
 * ₹53 Cr — and nothing about the page looks broken.
 */
const RAW_PORTFOLIO = {
  org_id: '00000000-0000-0000-0000-000000000001',
  name: 'Jar',
  slug: 'jar',
  business_model: 'd2c',
  sector: 'Fintech',
  org_status: 'active',
  fund: 'Fund II',
  reporting_currency: 'INR',
  reporting_freshness: 'late',
  period_month: '2026-09-01',
  revenue_net: '539135857.7',
  revenue_mom: '-5.8',
  revenue_yoy: '112.4',
  cm1: '382609233.8',
  cm2: '308695603.2',
  cm1_pct: '71.00',
  cm2_pct: '57.26',
  gross_margin_pct: '71.00',
  net_burn: '-171740852.8',
  burn_3m_avg: '-170500000.00',
  runway_months: null,
  cash_balance: '1365247313',
  headcount: '214',
  orders: '0',
  months_stale: '2',
  ebitda: '171740852.8',
  ebitda_pct: '31.9',
} satisfies Record<keyof PortfolioRow, unknown>

const PORTFOLIO_TEXT_KEYS = new Set([
  'org_id',
  'name',
  'slug',
  'business_model',
  'sector',
  'org_status',
  'fund',
  'reporting_currency',
  'reporting_freshness',
  'period_month',
])

describe('toPortfolioRow', () => {
  it('turns every numeric column into a number', () => {
    const row = toPortfolioRow(RAW_PORTFOLIO)
    for (const key of Object.keys(RAW_PORTFOLIO)) {
      if (PORTFOLIO_TEXT_KEYS.has(key)) continue
      const value = row[key as keyof PortfolioRow]
      expect(
        value === null || typeof value === 'number',
        `${key} came back as ${typeof value} — add it to PORTFOLIO_NUMERIC`,
      ).toBe(true)
    }
  })

  it('coerces the EBITDA columns, so the toggle sorts numerically', () => {
    const row = toPortfolioRow(RAW_PORTFOLIO)
    expect(row.ebitda).toBe(171740852.8)
    expect(row.ebitda_pct).toBe(31.9)
  })

  it('sorts by revenue numerically, not lexicographically', () => {
    // '9000000' > '53913585' as strings. This is what the coercion buys.
    const rows = [
      toPortfolioRow({ ...RAW_PORTFOLIO, slug: 'small', revenue_net: '9000000' }),
      toPortfolioRow({ ...RAW_PORTFOLIO, slug: 'big', revenue_net: '539135857.7' }),
    ]
    rows.sort((a, b) => (b.revenue_net ?? 0) - (a.revenue_net ?? 0))
    expect(rows.map((r) => r.slug)).toEqual(['big', 'small'])
  })

  it('leaves text columns untouched', () => {
    const row = toPortfolioRow(RAW_PORTFOLIO)
    expect(row.name).toBe('Jar')
    expect(row.period_month).toBe('2026-09-01')
    expect(row.reporting_freshness).toBe('late')
  })

  it('does not mutate the row it was given', () => {
    const raw = { ...RAW_PORTFOLIO }
    toPortfolioRow(raw)
    expect(raw.revenue_net).toBe('539135857.7')
  })

  it('survives a company that has never reported', () => {
    // portfolio_latest left-joins, so every metric is null for such a row.
    const empty = Object.fromEntries(
      Object.keys(RAW_PORTFOLIO).map((k) => [k, PORTFOLIO_TEXT_KEYS.has(k) ? 'x' : null]),
    )
    const row = toPortfolioRow(empty)
    expect(row.revenue_net).toBeNull()
    expect(row.ebitda).toBeNull()
    expect(row.months_stale).toBeNull()
  })
})

/** Same contract for the month-by-month view. */
const RAW_DERIVED = {
  period_id: '00000000-0000-0000-0000-0000000000aa',
  org_id: '00000000-0000-0000-0000-000000000001',
  period_month: '2026-09-01',
  status: 'approved',
  revenue_net: '539135857.7',
  revenue_gross: null,
  discounts: null,
  cogs: '156526623.9',
  fulfilment_cost: null,
  packaging_cost: null,
  payment_gateway_cost: null,
  marketing_spend: '73913630.55',
  salaries: '56257765.42',
  other_opex: '64633489.79',
  cash_balance: '1365247313',
  headcount: '214',
  orders: null,
  cm1: '382609233.8',
  cm2: '308695603.25',
  gross_margin: '382609233.8',
  total_cost: '351331509.66',
  net_burn: '-171740852.8',
  aov: null,
  cm1_pct: '71.00',
  cm2_pct: '57.26',
  gross_margin_pct: '71.00',
  runway_months: null,
  burn_3m_avg: '-170500000.00',
  revenue_mom: '-5.8',
  revenue_yoy: '112.4',
  ebitda: '171740852.8',
  ebitda_pct: '31.9',
} satisfies Record<keyof DerivedRow, unknown>

const DERIVED_TEXT_KEYS = new Set(['period_id', 'org_id', 'period_month', 'status'])

describe('toDerivedRow', () => {
  it('turns every numeric column into a number', () => {
    const row = toDerivedRow(RAW_DERIVED)
    for (const key of Object.keys(RAW_DERIVED)) {
      if (DERIVED_TEXT_KEYS.has(key)) continue
      const value = row[key as keyof DerivedRow]
      expect(
        value === null || typeof value === 'number',
        `${key} came back as ${typeof value} — add it to DERIVED_NUMERIC`,
      ).toBe(true)
    }
  })

  it('coerces EBITDA, which the monthly table charts and sums', () => {
    const row = toDerivedRow(RAW_DERIVED)
    expect(row.ebitda).toBe(171740852.8)
    expect(row.ebitda_pct).toBe(31.9)
  })

  it('keeps a reported cost of exactly zero distinct from an unreported one', () => {
    const row = toDerivedRow({ ...RAW_DERIVED, marketing_spend: '0', salaries: null })
    expect(row.marketing_spend).toBe(0)
    expect(row.salaries).toBeNull()
  })
})

describe('median', () => {
  it('averages the middle pair for an even count', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5)
  })

  it('takes the middle value for an odd count', () => {
    expect(median([3, 1, 2])).toBe(2)
  })

  it('does not depend on input order', () => {
    expect(median([57.3, 9.2, 71.0, 13.6])).toBe(median([71.0, 13.6, 57.3, 9.2]))
  })

  it('handles negative margins, which several companies have', () => {
    expect(median([-224.1, -86.7, -32.6])).toBe(-86.7)
  })

  it('returns null rather than NaN for an empty set', () => {
    // A business model with no reporting companies must not benchmark to NaN.
    expect(median([])).toBeNull()
    expect(median([Number.NaN])).toBeNull()
  })

  it('ignores non-finite values instead of poisoning the result', () => {
    expect(median([1, Number.NaN, 3])).toBe(2)
  })
})
