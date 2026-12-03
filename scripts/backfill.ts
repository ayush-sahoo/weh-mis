/**
 * One-off backfill of the real portfolio MIS from the Q1/Q2 FY27 packs.
 *
 * Kept in the repo because it documents exactly how the loaded history got
 * there: which workbook and sheet each company came from, and how units were
 * read. Re-run it when a new quarter's pack arrives rather than re-deriving it.
 *
 * It imports the shipped extraction code rather than re-implementing the
 * prompt, signs in as a WEH member, and works through RLS exactly as the app
 * does — there is no service-role key here. Credentials are read from a JSON
 * file passed on the command line, deliberately kept outside the repo.
 *
 * Everything it writes lands as `needs_review`; approving is a human step in
 * the portal, never this script's job.
 *
 *   extract <jobs.json> <outdir> <creds.json> [slug]   read months out of the workbooks
 *   load    <jobs.json> <outdir> <creds.json> [slug]   write them to the database
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as XLSX from 'xlsx'
import { createClient } from '@supabase/supabase-js'
import { DeepSeekProvider } from '../lib/extraction/deepseek'
import type { HistoryResult, MetricDefinition } from '../lib/extraction/schema'

for (const line of fs.readFileSync('.env.local', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m) process.env[m[1]] ??= m[2].trim()
}

type Job = {
  slug: string
  name: string
  business_model: string
  sector: string
  fund: string
  file: string
  sheet: string
  /** Month columns per request; lower it for a sheet the model chokes on. */
  max_months?: number
  /**
   * For a company that reports in something other than rupees. Rates are the
   * ones its own sheet states, applied from the given month onward, so the
   * stored figure still traces back to the document.
   */
  fx_to_inr?: { from: string; rate: number }[]
}

const [, , mode, jobsFile, outDir, credsFile, only] = process.argv
const JOBS: Job[] = JSON.parse(fs.readFileSync(jobsFile, 'utf8'))

// Credentials live outside the repository, so they cannot be committed.
const CREDS: { email: string; password: string } = JSON.parse(
  fs.readFileSync(credsFile, 'utf8'),
)

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
)

async function signIn() {
  const { error } = await supabase.auth.signInWithPassword({
    email: CREDS.email,
    password: CREDS.password,
  })
  if (error) throw new Error(`sign-in failed: ${error.message}`)
}

async function definitions(): Promise<(MetricDefinition & { business_models: string[] })[]> {
  const { data, error } = await supabase
    .from('metric_definitions')
    .select('*')
    .eq('is_derived', false)
    .order('display_order')
  if (error) throw new Error(`metric_definitions: ${error.message}`)
  return data as never
}

/**
 * Split a wide sheet into column windows, each keeping the label columns.
 *
 * A sheet carrying four years of months is both too much input and far too
 * much output for one call — the model simply returns nothing. Cutting it into
 * windows of months, each still carrying the row labels and the header rows,
 * keeps every call small enough to answer and the pieces reassemble cleanly
 * because each month is independent of the others.
 */
function sheetChunks(file: string, sheet: string, maxMonths: number): string[] {
  const rows = sheetRows(file, sheet)
  if (!rows.length) return []

  const monthish = (v: unknown) => {
    if (v instanceof Date) return true
    const s = String(v ?? '').trim()
    if (!s) return false
    return (
      /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s) ||
      /^\d{4}-\d{2}/.test(s) ||
      /^[A-Za-z]{3}[-' ]?\d{2,4}$/.test(s)
    )
  }

  // The header row is whichever of the first dozen rows looks most like months.
  let best = { row: -1, cols: [] as number[] }
  rows.slice(0, 12).forEach((r, i) => {
    const cols = r.map((c, j) => (monthish(c) ? j : -1)).filter((j) => j >= 0)
    if (cols.length > best.cols.length) best = { row: i, cols }
  })

  const width = Math.max(...rows.map((r) => r.length))
  if (best.cols.length <= maxMonths) return [toCsv(rows, range(0, width))]

  // Everything left of the first month column is labels, and travels with
  // every window so each chunk still reads as a table.
  const labelCols = range(0, Math.max(1, best.cols[0]))
  const out: string[] = []
  for (let i = 0; i < best.cols.length; i += maxMonths) {
    out.push(toCsv(rows, [...labelCols, ...best.cols.slice(i, i + maxMonths)]))
  }
  return out
}

function range(a: number, b: number) {
  return Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i)
}

function toCsv(rows: unknown[][], cols: number[]): string {
  return rows
    .map((r) =>
      cols
        .map((c) => {
          const v = r[c]
          const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '')
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\n')
}

function sheetRows(file: string, sheet: string): unknown[][] {
  const wb = XLSX.readFile(file, { cellDates: true })
  const norm = (s: string) => s.trim().toLowerCase()
  const name = wb.SheetNames.find((n) => norm(n) === norm(sheet))
  if (!name) throw new Error(`no sheet "${sheet}" — has ${wb.SheetNames.join(' | ')}`)
  return XLSX.utils.sheet_to_json(wb.Sheets[name], {
    header: 1,
    blankrows: false,
    defval: '',
  }) as unknown[][]
}

/** One sheet to CSV. Sending the whole workbook buries the P&L in noise. */
function sheetCsv(file: string, sheet: string): string {
  const wb = XLSX.readFile(file, { cellDates: true })
  // Several of these workbooks have sheet names with stray case or trailing
  // spaces, so match loosely rather than making the caller guess exactly.
  const norm = (s: string) => s.trim().toLowerCase()
  const name = wb.SheetNames.find((n) => norm(n) === norm(sheet))
  const ws = name ? wb.Sheets[name] : undefined
  if (!ws) {
    throw new Error(`no sheet "${sheet}" — has ${wb.SheetNames.join(' | ')}`)
  }
  const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false, skipHidden: true })
  return csv.length > 160_000 ? `${csv.slice(0, 160_000)}\n…[truncated]` : csv
}

async function extract() {
  const defs = await definitions()
  const provider = new DeepSeekProvider()

  for (const job of JOBS) {
    if (only && job.slug !== only) continue
    const outFile = path.join(outDir, `${job.slug}.json`)
    if (fs.existsSync(outFile)) {
      console.log(`SKIP ${job.slug} (already extracted)`)
      continue
    }
    try {
      const isPdf = job.file.toLowerCase().endsWith('.pdf')
      // A PDF goes up whole: the Files API parses it, and an investor update
      // is a few pages, not a years-wide grid that needs splitting.
      const chunks = isPdf ? [''] : sheetChunks(job.file, job.sheet, job.max_months ?? 15)
      const scoped = defs.filter(
        (d) => !d.business_models?.length || d.business_models.includes(job.business_model),
      )
      const t0 = Date.now()

      const merged: HistoryResult = {
        detected_unit_scale: 'unknown',
        detected_currency: null,
        source_sheet: job.sheet,
        periods: [],
        warnings: [],
      }
      let cost = 0
      let inTok = 0
      let outTok = 0
      let model = ''

      for (const [i, text] of chunks.entries()) {
        const out = await provider.extractHistory!({
          kind: isPdf ? 'pdf' : 'xlsx',
          text: isPdf ? undefined : text,
          base64: isPdf ? fs.readFileSync(job.file).toString('base64') : undefined,
          mimeType: isPdf ? 'application/pdf' : undefined,
          fileName: isPdf
            ? `${job.name} — ${path.basename(job.file)}`
            : `${job.name} — ${path.basename(job.file)} [${job.sheet}` +
              (chunks.length > 1 ? `, part ${i + 1} of ${chunks.length}` : '') +
              ']',
          companyName: job.name,
          businessModel: job.business_model,
          definitions: scoped,
        })
        // The scale note lives in the header, which every chunk carries, so
        // the first definite answer stands for the sheet.
        if (merged.detected_unit_scale === 'unknown') {
          merged.detected_unit_scale = out.result.detected_unit_scale
        }
        merged.detected_currency ??= out.result.detected_currency
        for (const p of out.result.periods) {
          if (!merged.periods.some((q) => q.period_month === p.period_month)) {
            merged.periods.push(p)
          }
        }
        for (const w of out.result.warnings) {
          if (!merged.warnings.includes(w)) merged.warnings.push(w)
        }
        cost += out.costUsd
        inTok += out.inputTokens
        outTok += out.outputTokens
        model = out.model
      }

      merged.periods.sort((a, b) => a.period_month.localeCompare(b.period_month))
      fs.writeFileSync(
        outFile,
        JSON.stringify(
          { job, result: merged, model, inputTokens: inTok, outputTokens: outTok, costUsd: cost },
          null,
          1,
        ),
      )
      const months = merged.periods.map((p) => p.period_month)
      console.log(
        `OK   ${job.slug.padEnd(16)} ${String(merged.periods.length).padStart(3)}mo ` +
          `${months[0] ?? '-'}..${months.at(-1) ?? '-'} ` +
          `scale=${merged.detected_unit_scale} $${cost.toFixed(4)} ` +
          `${((Date.now() - t0) / 1000).toFixed(0)}s` +
          (chunks.length > 1 ? ` (${chunks.length} parts)` : '') +
          (merged.warnings.length
            ? `\n     ! ${merged.warnings.slice(0, 2).join(' / ').slice(0, 200)}`
            : ''),
      )
    } catch (e) {
      console.log(`FAIL ${job.slug.padEnd(16)} ${(e as Error).message.slice(0, 200)}`)
    }
  }
}

function slugify(s: string) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

async function load() {
  const { data: me } = await supabase.auth.getUser()
  const userId = me.user!.id

  // Which keys are money, straight from the catalogue rather than a list here
  // that would drift the moment a metric is added.
  const MONEY = new Set(
    (await definitions()).filter((d) => d.unit === 'currency').map((d) => d.key),
  )

  for (const job of JOBS) {
    if (only && job.slug !== only) continue
    const file = path.join(outDir, `${job.slug}.json`)
    if (!fs.existsSync(file)) {
      console.log(`SKIP ${job.slug} (no extraction)`)
      continue
    }
    const { result } = JSON.parse(fs.readFileSync(file, 'utf8')) as { result: HistoryResult }

    // Company
    let { data: org } = await supabase
      .from('organizations')
      .select('id')
      .eq('slug', slugify(job.slug))
      .maybeSingle()

    if (!org) {
      const ins = await supabase
        .from('organizations')
        .insert({
          name: job.name,
          slug: slugify(job.slug),
          business_model: job.business_model,
          sector: job.sector,
          fund: job.fund,
          status: 'active',
        })
        .select('id')
        .single()
      if (ins.error) {
        console.log(`FAIL ${job.slug} org: ${ins.error.message}`)
        continue
      }
      org = ins.data
    }

    // The model's reading notes — which sheet rows it merged, which columns it
    // skipped, where the scale changed — apply to every month in the document,
    // so each period carries them. They are the reviewer's shortest route to
    // judging whether a figure means what they think it means.
    // A sheet denominated in dollars has to be converted, or the portfolio
    // table silently compares dollars against rupees. The rate comes from the
    // document itself and is recorded alongside the figures.
    const fxFor = (month: string): number => {
      if (!job.fx_to_inr?.length) return 1
      const bands = [...job.fx_to_inr].sort((a, b) => a.from.localeCompare(b.from))
      let rate = 1
      for (const b of bands) if (month >= b.from) rate = b.rate
      return rate
    }
    const converting = Boolean(job.fx_to_inr?.length)

    const provenance = [
      `Backfilled from ${path.basename(job.file)} › ${result.source_sheet ?? job.sheet}`,
      `Figures read as ${result.detected_unit_scale} and normalised to absolute ${
        result.detected_currency ?? 'INR'
      }.`,
      ...(converting
        ? [
            `Converted to INR at the rates this sheet states: ${job
              .fx_to_inr!.map((b) => `${b.rate}/USD from ${b.from}`)
              .join(', ')}.`,
          ]
        : []),
      ...(result.warnings.length ? ['', 'Extraction notes:', ...result.warnings.map((w) => `• ${w}`)] : []),
    ].join('\n')

    let periods = 0
    let values = 0
    for (const p of result.periods) {
      if (!/^\d{4}-\d{2}$/.test(p.period_month)) continue
      const month = `${p.period_month}-01`

      const up = await supabase
        .from('mis_periods')
        .upsert(
          {
            org_id: org.id,
            period_month: month,
            status: 'needs_review',
            submitted_by: userId,
            notes: provenance,
          },
          { onConflict: 'org_id,period_month' },
        )
        .select('id')
        .single()
      if (up.error) {
        console.log(`FAIL ${job.slug} ${month}: ${up.error.message}`)
        continue
      }

      const rate = fxFor(p.period_month)
      const rows = p.metrics
        .filter((m) => m.value !== null && Number.isFinite(m.value))
        .map((m) => ({
          period_id: up.data.id,
          metric_key: m.key,
          // Counts and percentages are not money and must not be scaled.
          value: rate !== 1 && MONEY.has(m.key) ? m.value! * rate : m.value,
          confidence: p.confidence,
          source_page: null,
          source_quote: `${path.basename(job.file)} › ${result.source_sheet ?? job.sheet}`,
        }))
      if (!rows.length) continue

      const mi = await supabase
        .from('mis_metrics')
        .upsert(rows, { onConflict: 'period_id,metric_key' })
      if (mi.error) {
        console.log(`FAIL ${job.slug} ${month} metrics: ${mi.error.message}`)
        continue
      }
      periods++
      values += rows.length
    }
    console.log(`LOAD ${job.slug.padEnd(16)} ${String(periods).padStart(3)} periods, ${values} values`)
  }
}

async function main() {
  await signIn()
  if (mode === 'extract') await extract()
  else if (mode === 'load') await load()
  else throw new Error('mode must be extract or load')
}

main().catch((e) => {
  console.error('FATAL', e.message)
  process.exit(1)
})
