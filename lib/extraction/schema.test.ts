import { describe, expect, it } from 'vitest'
import {
  UNIT_SCALES,
  buildExtractionSchema,
  buildHistorySchema,
  buildHistorySystemPrompt,
  buildSystemPrompt,
  type MetricDefinition,
} from './schema'

const KEYS = ['revenue_net', 'cogs', 'marketing_spend', 'ebitda', 'cash_balance']

const DEFS: MetricDefinition[] = [
  {
    key: 'revenue_net',
    label: 'Net revenue',
    category: 'revenue',
    unit: 'currency',
    is_core: true,
    is_derived: false,
    description: 'Revenue after discounts and returns',
    display_order: 1,
  },
  {
    key: 'ebitda',
    label: 'EBITDA',
    category: 'profitability',
    unit: 'currency',
    is_core: true,
    is_derived: false,
    description: null,
    display_order: 2,
  },
]

/** A payload with one required field missing, for the "must be present" cases. */
function omit<T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> {
  const copy = { ...obj }
  delete copy[key]
  return copy
}

const VALID_SINGLE = {
  period_month: '2026-09',
  detected_unit_scale: 'lakhs',
  detected_currency: 'INR',
  metrics: [
    {
      key: 'revenue_net',
      value: 539135857.7,
      confidence: 0.95,
      source_page: 3,
      source_quote: 'Net Revenue 5,391.36',
    },
  ],
  warnings: [],
}

describe('buildExtractionSchema', () => {
  const schema = buildExtractionSchema(KEYS)

  it('accepts a well-formed single-month extraction', () => {
    expect(schema.safeParse(VALID_SINGLE).success).toBe(true)
  })

  it('rejects a metric key that is not in the catalogue', () => {
    // The model is told to use catalogue keys. An invented key would insert a
    // metric nothing renders and no definition explains.
    const bad = { ...VALID_SINGLE, metrics: [{ ...VALID_SINGLE.metrics[0], key: 'mrr_growth' }] }
    expect(schema.safeParse(bad).success).toBe(false)
  })

  it('rejects a figure sent as a string', () => {
    // '5,391.36' would become NaN or 5 downstream. Numbers only.
    const bad = { ...VALID_SINGLE, metrics: [{ ...VALID_SINGLE.metrics[0], value: '5391.36' }] }
    expect(schema.safeParse(bad).success).toBe(false)
  })

  it('allows a null value, for a metric present but blank in the source', () => {
    const ok = { ...VALID_SINGLE, metrics: [{ ...VALID_SINGLE.metrics[0], value: null }] }
    expect(schema.safeParse(ok).success).toBe(true)
  })

  it('rejects a confidence outside 0-1', () => {
    // A model reporting 95 instead of 0.95 would clear every review threshold.
    for (const confidence of [95, 1.5, -0.1]) {
      const bad = { ...VALID_SINGLE, metrics: [{ ...VALID_SINGLE.metrics[0], confidence }] }
      expect(schema.safeParse(bad).success, `confidence ${confidence}`).toBe(false)
    }
    expect(
      schema.safeParse({
        ...VALID_SINGLE,
        metrics: [{ ...VALID_SINGLE.metrics[0], confidence: 0 }],
      }).success,
    ).toBe(true)
  })

  it('rejects a fractional source page', () => {
    const bad = { ...VALID_SINGLE, metrics: [{ ...VALID_SINGLE.metrics[0], source_page: 2.5 }] }
    expect(schema.safeParse(bad).success).toBe(false)
  })

  it('requires the detected unit scale, and only from the known list', () => {
    // Misreading "₹ in Lakhs" is the worst failure available, so the scale the
    // model used is recorded rather than assumed.
    expect(schema.safeParse(omit(VALID_SINGLE, 'detected_unit_scale')).success).toBe(false)
    expect(schema.safeParse({ ...VALID_SINGLE, detected_unit_scale: 'rupees' }).success).toBe(false)
    for (const scale of UNIT_SCALES) {
      expect(
        schema.safeParse({ ...VALID_SINGLE, detected_unit_scale: scale }).success,
        scale,
      ).toBe(true)
    }
  })

  it('allows a null month, for a document that states none', () => {
    expect(schema.safeParse({ ...VALID_SINGLE, period_month: null }).success).toBe(true)
  })

  it('requires warnings to be present, even when empty', () => {
    // Absent means "the model did not answer"; empty means "nothing to flag".
    expect(schema.safeParse(omit(VALID_SINGLE, 'warnings')).success).toBe(false)
  })

  it('accepts a document with no readable metrics at all', () => {
    // A failed read belongs in the review queue with its warnings, not dropped.
    const empty = { ...VALID_SINGLE, metrics: [], warnings: ['Scanned image, figures illegible'] }
    expect(schema.safeParse(empty).success).toBe(true)
  })
})

const VALID_HISTORY = {
  detected_unit_scale: 'absolute',
  detected_currency: 'INR',
  source_sheet: 'P&L Monthly',
  periods: [
    {
      period_month: '2026-08',
      confidence: 0.9,
      metrics: [{ key: 'revenue_net', value: 452000000 }],
    },
    {
      period_month: '2026-09',
      confidence: 0.9,
      metrics: [{ key: 'revenue_net', value: 539135857.7 }],
    },
  ],
  warnings: [],
}

describe('buildHistorySchema', () => {
  const schema = buildHistorySchema(KEYS)

  it('accepts a multi-month backfill', () => {
    expect(schema.safeParse(VALID_HISTORY).success).toBe(true)
  })

  it('requires a month on every period', () => {
    // A column the model could not date must not land as an undated period.
    const bad = {
      ...VALID_HISTORY,
      periods: [{ confidence: 0.9, metrics: [{ key: 'revenue_net', value: 1 }] }],
    }
    expect(schema.safeParse(bad).success).toBe(false)
  })

  it('requires per-month confidence, so one shaky column can still be caught', () => {
    const bad = {
      ...VALID_HISTORY,
      periods: [{ period_month: '2026-09', metrics: [{ key: 'revenue_net', value: 1 }] }],
    }
    expect(schema.safeParse(bad).success).toBe(false)
  })

  it('drops the per-cell quote the single-month schema demands', () => {
    // Thirty months of twenty metrics is six hundred quotes; provenance for a
    // backfill is recorded per document and sheet instead.
    const period = VALID_HISTORY.periods[0]
    const parsed = schema.parse(VALID_HISTORY)
    expect(Object.keys(parsed.periods[0].metrics[0]).sort()).toEqual(['key', 'value'])
    expect(period.metrics[0]).not.toHaveProperty('source_quote')
  })

  it('accepts an empty period list, for a sheet with no month columns', () => {
    const empty = { ...VALID_HISTORY, periods: [], warnings: ['No month columns found'] }
    expect(schema.safeParse(empty).success).toBe(true)
  })

  it('still rejects uncatalogued keys and string values', () => {
    const badKey = {
      ...VALID_HISTORY,
      periods: [{ period_month: '2026-09', confidence: 0.9, metrics: [{ key: 'gmv', value: 1 }] }],
    }
    const badValue = {
      ...VALID_HISTORY,
      periods: [
        { period_month: '2026-09', confidence: 0.9, metrics: [{ key: 'cogs', value: '1' }] },
      ],
    }
    expect(schema.safeParse(badKey).success).toBe(false)
    expect(schema.safeParse(badValue).success).toBe(false)
  })
})

describe('system prompts', () => {
  it('lists the catalogue the model is allowed to use', () => {
    const prompt = buildSystemPrompt(DEFS, 'Jar', 'd2c')
    expect(prompt).toContain('Jar')
    expect(prompt).toContain('d2c')
    expect(prompt).toContain('revenue_net')
    expect(prompt).toContain('Revenue after discounts and returns')
  })

  it('omits the dash for a metric with no description', () => {
    const prompt = buildSystemPrompt(DEFS, 'Jar', 'd2c')
    expect(prompt).toContain('- ebitda (currency): EBITDA\n')
  })

  it('states the lakh and crore multipliers in both prompts', () => {
    // The one instruction that must never go missing: a sheet headed
    // "₹ in Lakhs" read naively is wrong by a factor of 100,000.
    for (const prompt of [
      buildSystemPrompt(DEFS, 'Jar', 'd2c'),
      buildHistorySystemPrompt(DEFS, 'Jar', 'd2c'),
    ]) {
      expect(prompt).toContain('100000')
      expect(prompt).toContain('10000000')
      expect(prompt).toContain('detected_unit_scale')
    }
  })

  it('forbids derived metrics, which are recomputed from inputs downstream', () => {
    for (const prompt of [
      buildSystemPrompt(DEFS, 'Jar', 'd2c'),
      buildHistorySystemPrompt(DEFS, 'Jar', 'd2c'),
    ]) {
      expect(prompt).toContain('Do not compute derived metrics')
    }
  })

  it('tells the history prompt to skip total and quarter columns', () => {
    const prompt = buildHistorySystemPrompt(DEFS, 'Jar', 'd2c')
    expect(prompt).toContain('Total')
    expect(prompt).toContain('YTD')
    expect(prompt).toContain('oldest first')
  })
})
