import { z } from 'zod'

export type MetricDefinition = {
  key: string
  label: string
  category: string
  unit: string
  is_core: boolean
  is_derived: boolean
  description: string | null
  display_order: number
}

/**
 * Units a founder's MIS might be denominated in. The single most dangerous
 * failure in Indian reporting is a sheet headed "₹ in Lakhs": read naively,
 * every figure is wrong by 10^5. The model normalises to absolute rupees and
 * separately reports the scale it detected, so a reviewer can sanity-check.
 */
export const UNIT_SCALES = [
  'absolute',
  'thousands',
  'lakhs',
  'crores',
  'millions',
  'unknown',
] as const

export function buildExtractionSchema(keys: string[]) {
  const keyEnum = z.enum(keys as [string, ...string[]])

  const metric = z.object({
    key: keyEnum.describe('Metric key from the catalogue'),
    value: z
      .number()
      .nullable()
      .describe('Absolute value in the reporting currency. Never scaled, never a string.'),
    confidence: z
      .number()
      .min(0)
      .max(1)
      .describe('0-1. Below 0.7 means the reviewer should check this closely.'),
    source_page: z
      .number()
      .int()
      .nullable()
      .describe('1-indexed page or sheet number the figure came from, null if unclear'),
    source_quote: z
      .string()
      .nullable()
      .describe(
        'Short verbatim snippet from the document showing this figure, so a human can verify it',
      ),
  })

  return z.object({
    period_month: z
      .string()
      .nullable()
      .describe('Reporting month as YYYY-MM. Null if the document does not state one.'),
    detected_unit_scale: z
      .enum(UNIT_SCALES)
      .describe('The scale figures were stated in before you normalised them'),
    detected_currency: z.string().nullable().describe('ISO code, e.g. INR or USD'),
    metrics: z.array(metric).describe('Only metrics actually present. Omit anything absent.'),
    warnings: z
      .array(z.string())
      .describe('Anything ambiguous, internally inconsistent, or that a reviewer should know'),
  })
}

export type ExtractionResult = {
  period_month: string | null
  detected_unit_scale: (typeof UNIT_SCALES)[number]
  detected_currency: string | null
  metrics: {
    key: string
    value: number | null
    confidence: number
    source_page: number | null
    source_quote: string | null
  }[]
  warnings: string[]
}

export function buildSystemPrompt(
  defs: MetricDefinition[],
  companyName: string,
  businessModel: string,
) {
  const catalogue = defs
    .map((d) => `- ${d.key} (${d.unit}): ${d.label}${d.description ? ` — ${d.description}` : ''}`)
    .join('\n')

  return `You extract monthly management information (MIS) from documents sent by startups to their investor, WEH Ventures.

The document is from ${companyName}, a ${businessModel} business.

## Metric catalogue

Extract only these keys. Omit any metric the document does not contain — never guess a value.

${catalogue}

## Rules

1. **Normalise every currency figure to absolute units.** Indian MIS is often headed "₹ in Lakhs" or "₹ in Cr". If figures are in lakhs, multiply by 100000; crores, by 10000000; thousands, by 1000; millions, by 1000000. Report the scale you detected in detected_unit_scale. Getting this wrong is the single worst error you can make, so check the sheet or page headers for a scale note before reading any number.
2. **Percentages are plain numbers**: 32% is 32, not 0.32.
3. **Costs are positive numbers.** If the document shows costs in brackets or with a minus sign, report the magnitude as positive. Only net_burn-style figures may legitimately be negative.
4. **Do not compute derived metrics.** Never return cm1, cm2, margins, runway or growth — those are calculated downstream from the inputs. Return only what is reported.
5. **One month only.** If the document covers several months, extract the most recent complete month and note the others in warnings.
6. **Quote your source.** For every metric, give a short verbatim snippet in source_quote and the page or sheet number, so a human can verify it in seconds.
7. **Confidence is honest.** Use below 0.7 when a label is ambiguous, a figure is handwritten or blurry, or you inferred the mapping rather than read it. A low-confidence number that is flagged is far more useful than a confident guess.
8. **Flag inconsistencies.** If stated totals do not reconcile with their components, say so in warnings rather than silently picking one.

Accuracy matters more than coverage. An omitted metric costs a reviewer one typed number; a wrong metric corrupts the fund's portfolio analytics.`
}

/**
 * Multi-period variant, for a sheet that carries months of history rather than
 * a single reporting month — the usual shape of a backfill, and of the
 * "whole year so far" workbooks founders tend to send.
 *
 * Deliberately leaner per metric than the single-month schema: no per-cell
 * quote or page. Thirty months of twenty metrics is six hundred quotes, which
 * does not fit in an output budget and earns little — the provenance that
 * matters here is the document and sheet, recorded on the period. Confidence
 * is kept, per period, so a visibly shaky month can still be caught.
 */
export function buildHistorySchema(keys: string[]) {
  const keyEnum = z.enum(keys as [string, ...string[]])

  const metric = z.object({
    key: keyEnum.describe('Metric key from the catalogue'),
    value: z
      .number()
      .nullable()
      .describe('Absolute value in the reporting currency. Never scaled, never a string.'),
  })

  const period = z.object({
    period_month: z
      .string()
      .describe('The month this column reports, as YYYY-MM. Never a quarter or a total.'),
    confidence: z
      .number()
      .min(0)
      .max(1)
      .describe('0-1 for this month as a whole. Below 0.7 means a reviewer should check it.'),
    metrics: z.array(metric).describe('Only metrics present for this month.'),
  })

  return z.object({
    detected_unit_scale: z
      .enum(UNIT_SCALES)
      .describe('The scale figures were stated in before you normalised them'),
    detected_currency: z.string().nullable().describe('ISO code, e.g. INR or USD'),
    source_sheet: z
      .string()
      .nullable()
      .describe('Name of the sheet the figures were read from'),
    periods: z.array(period).describe('One entry per month column, oldest first.'),
    warnings: z
      .array(z.string())
      .describe('Anything ambiguous, inconsistent, or that a reviewer should know'),
  })
}

export type HistoryResult = {
  detected_unit_scale: (typeof UNIT_SCALES)[number]
  detected_currency: string | null
  source_sheet: string | null
  periods: {
    period_month: string
    confidence: number
    metrics: { key: string; value: number | null }[]
  }[]
  warnings: string[]
}

export function buildHistorySystemPrompt(
  defs: MetricDefinition[],
  companyName: string,
  businessModel: string,
) {
  const catalogue = defs
    .map((d) => `- ${d.key} (${d.unit}): ${d.label}${d.description ? ` — ${d.description}` : ''}`)
    .join('\n')

  return `You extract a monthly history of management information (MIS) from a spreadsheet a startup sent to its investor, WEH Ventures.

The document is from ${companyName}, a ${businessModel} business.

## Metric catalogue

Extract only these keys. Omit any metric a month does not contain — never guess a value.

${catalogue}

## Rules

1. **Every month, one entry each.** The sheet lays months out as columns. Return one period per month column, oldest first, using the month that column heads.
2. **Ignore non-month columns.** Sheets routinely carry "Total", "Grand Total", "FY25", "Budget", "YTD", "Q1" or variance columns beside the real months. Never emit a period for one. If a column header is a year or a quarter rather than a month, skip it.
3. **Normalise every currency figure to absolute units.** Indian MIS is often headed "₹ in Lakhs" or "₹ in Cr". Lakhs multiply by 100000; crores by 10000000; thousands by 1000; millions by 1000000. Report the scale in detected_unit_scale. Getting this wrong is the single worst error you can make, so find the scale note before reading any number.
4. **Percentages are plain numbers**: 32% is 32, not 0.32. A sheet storing 0.32 as a ratio still means 32.
5. **Costs are positive numbers.** If the sheet shows costs in brackets or negative, report the magnitude as positive. Only net_burn-style figures may legitimately be negative.
6. **Do not compute derived metrics.** Never return cm1, cm2, margins, runway or growth even where the sheet shows them — those are recalculated downstream from the inputs. Return only reported inputs.
7. **Resolve the year carefully.** Indian fiscal sheets run April to March, and headers are often "Apr", "May" with the year stated once. Work out each column's real calendar year from the sheet's run order, and never emit two columns with the same YYYY-MM.
8. **Confidence is honest, per month.** Use below 0.7 for a month whose column was partly blank, provisional, or whose mapping you inferred.
9. **Flag inconsistencies** in warnings rather than silently picking one reading.

Accuracy matters more than coverage. An omitted metric costs a reviewer one typed number; a wrong metric corrupts the fund's portfolio analytics.`
}
