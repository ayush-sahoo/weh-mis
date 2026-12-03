import type { ExtractionResult, HistoryResult, MetricDefinition } from './schema'
import type { DocumentKind } from './documents'

export type ExtractionInput = {
  kind: DocumentKind
  /** Base64 for PDFs. */
  base64?: string
  /** Plain text for spreadsheets, CSV and pasted briefs. */
  text?: string
  fileName: string
  mimeType?: string | null
  companyName: string
  businessModel: string
  definitions: MetricDefinition[]
}

export type ExtractionOutcome = {
  result: ExtractionResult
  model: string
  inputTokens: number
  outputTokens: number
  /** Model tokens plus any per-page document parsing the provider charged. */
  costUsd: number
  notes?: string[]
}

export type HistoryOutcome = {
  result: HistoryResult
  model: string
  inputTokens: number
  outputTokens: number
  costUsd: number
  notes?: string[]
}

export interface ExtractionProvider {
  readonly name: string
  readonly model: string
  isConfigured(): boolean
  /** Whether this provider can read a PDF without local text extraction. */
  supportsPdf(): boolean
  extract(input: ExtractionInput): Promise<ExtractionOutcome>
  /**
   * Pull every month a document carries, not just the latest. Optional: a
   * provider without it simply cannot backfill history.
   */
  extractHistory?(input: ExtractionInput): Promise<HistoryOutcome>
}

export class ExtractionNotConfiguredError extends Error {}
