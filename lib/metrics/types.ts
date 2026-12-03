/**
 * Postgres `numeric` arrives over PostgREST as a *string* to preserve precision.
 * Everything read out of the analytics views goes through num() — otherwise
 * sorting is lexicographic and arithmetic concatenates.
 */
export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export type BusinessModel = 'd2c' | 'saas' | 'marketplace' | 'lending' | 'other'
export type Freshness = 'current' | 'late' | 'stale' | 'never'
export type PeriodStatus = 'draft' | 'extracted' | 'needs_review' | 'approved'

export type PortfolioRow = {
  org_id: string
  name: string
  slug: string
  business_model: BusinessModel
  sector: string | null
  org_status: string
  fund: string | null
  reporting_currency: string
  period_month: string | null
  revenue_net: number | null
  revenue_mom: number | null
  revenue_yoy: number | null
  cm1: number | null
  cm2: number | null
  cm1_pct: number | null
  cm2_pct: number | null
  gross_margin_pct: number | null
  net_burn: number | null
  burn_3m_avg: number | null
  runway_months: number | null
  cash_balance: number | null
  headcount: number | null
  orders: number | null
  months_stale: number | null
  reporting_freshness: Freshness
  /** The founder's own EBITDA figure, not revenue less the cost lines. */
  ebitda: number | null
  ebitda_pct: number | null
}

const PORTFOLIO_NUMERIC = [
  'revenue_net', 'revenue_mom', 'revenue_yoy', 'cm1', 'cm2', 'cm1_pct', 'cm2_pct',
  'gross_margin_pct', 'net_burn', 'burn_3m_avg', 'runway_months', 'cash_balance',
  'ebitda', 'ebitda_pct',
  'headcount', 'orders', 'months_stale',
] as const

export function toPortfolioRow(raw: Record<string, unknown>): PortfolioRow {
  const out = { ...raw } as Record<string, unknown>
  for (const k of PORTFOLIO_NUMERIC) out[k] = num(raw[k])
  return out as PortfolioRow
}

export type DerivedRow = {
  period_id: string
  org_id: string
  period_month: string
  status: PeriodStatus
  revenue_net: number | null
  revenue_gross: number | null
  discounts: number | null
  cogs: number | null
  fulfilment_cost: number | null
  packaging_cost: number | null
  payment_gateway_cost: number | null
  marketing_spend: number | null
  salaries: number | null
  other_opex: number | null
  cash_balance: number | null
  headcount: number | null
  orders: number | null
  cm1: number | null
  cm2: number | null
  gross_margin: number | null
  total_cost: number | null
  net_burn: number | null
  aov: number | null
  cm1_pct: number | null
  cm2_pct: number | null
  gross_margin_pct: number | null
  runway_months: number | null
  burn_3m_avg: number | null
  revenue_mom: number | null
  revenue_yoy: number | null
  /** The founder's own EBITDA figure, not revenue less the cost lines. */
  ebitda: number | null
  ebitda_pct: number | null
}

const DERIVED_NUMERIC = [
  'revenue_net', 'revenue_gross', 'discounts', 'cogs', 'fulfilment_cost',
  'packaging_cost', 'payment_gateway_cost', 'marketing_spend', 'salaries',
  'other_opex', 'cash_balance', 'headcount', 'orders', 'cm1', 'cm2',
  'gross_margin', 'total_cost', 'net_burn', 'aov', 'cm1_pct', 'cm2_pct',
  'gross_margin_pct', 'runway_months', 'burn_3m_avg', 'revenue_mom', 'revenue_yoy',
  'ebitda', 'ebitda_pct',
] as const

export function toDerivedRow(raw: Record<string, unknown>): DerivedRow {
  const out = { ...raw } as Record<string, unknown>
  for (const k of DERIVED_NUMERIC) out[k] = num(raw[k])
  return out as DerivedRow
}

export function median(values: number[]): number | null {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (!xs.length) return null
  const mid = Math.floor(xs.length / 2)
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2
}
