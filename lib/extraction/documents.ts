import * as XLSX from 'xlsx'
import type Anthropic from '@anthropic-ai/sdk'

export type DocumentKind = 'pdf' | 'xlsx' | 'csv' | 'text'

export function kindFromFile(fileName: string, mimeType?: string | null): DocumentKind {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'pdf' || mimeType === 'application/pdf') return 'pdf'
  if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm') return 'xlsx'
  if (ext === 'csv' || ext === 'tsv') return 'csv'
  return 'text'
}

/**
 * Spreadsheet to text. Sent as text rather than as an image of a sheet: it is
 * deterministic, far cheaper in tokens, and keeps the cell values exact.
 * Sheet names are preserved so the model can cite one as a "page".
 */
export function spreadsheetToText(buffer: ArrayBuffer): string {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const parts: string[] = []

  wb.SheetNames.forEach((name, i) => {
    const sheet = wb.Sheets[name]
    if (!sheet) return
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false, skipHidden: true })
    if (!csv.trim()) return
    // Guard against a pathological sheet blowing the context window.
    const clipped = csv.length > 180_000 ? `${csv.slice(0, 180_000)}\n…[sheet truncated]` : csv
    parts.push(`### Sheet ${i + 1}: ${name}\n\n${clipped}`)
  })

  if (!parts.length) return '[The workbook contained no readable cells.]'
  return parts.join('\n\n')
}

export function csvToText(text: string): string {
  return text.length > 180_000 ? `${text.slice(0, 180_000)}\n…[truncated]` : text
}

/** Claude's PDF ceiling is 32 MB per request; the bucket caps uploads at 30. */
export const MAX_PDF_BYTES = 30 * 1024 * 1024

export function buildContentBlocks(
  kind: DocumentKind,
  payload: { base64?: string; text?: string },
  fileName: string,
): Anthropic.ContentBlockParam[] {
  const instruction = {
    type: 'text' as const,
    text: `Extract the monthly MIS from "${fileName}" following the rules in your instructions. Check for a unit-scale note (for example "₹ in Lakhs") before reading any figure.`,
  }

  if (kind === 'pdf') {
    if (!payload.base64) throw new Error('PDF content missing')
    return [
      {
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: payload.base64,
        },
      },
      instruction,
    ]
  }

  return [
    { type: 'text', text: `<document name="${fileName}">\n${payload.text ?? ''}\n</document>` },
    instruction,
  ]
}
