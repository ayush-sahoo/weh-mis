import { z } from 'zod'
import {
  buildExtractionSchema,
  buildHistorySchema,
  buildHistorySystemPrompt,
  buildSystemPrompt,
  type ExtractionResult,
  type HistoryResult,
} from './schema'
import type {
  ExtractionInput,
  ExtractionOutcome,
  ExtractionProvider,
  HistoryOutcome,
} from './provider'

const BASE_URL = 'https://api.deepseek.com'

/** Files and vision are Flash-only; v4-pro is text-in. */
export const DEEPSEEK_MODEL = 'deepseek-flash'

// deepseek-flash, USD per million tokens at peak rates (off-peak is half, so
// this over-estimates rather than under-estimates).
const INPUT_PER_MTOK = 0.3
const OUTPUT_PER_MTOK = 1.2
// Document parsing, billed once per page at upload.
const PARSE_PER_PAGE = 0.225 / 1000

const TOOL_NAME = 'submit_mis'

type ChatResponse = {
  choices?: {
    message?: {
      content?: string | null
      tool_calls?: { function?: { name?: string; arguments?: string } }[]
    }
    finish_reason?: string
  }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
  error?: { message?: string }
}

/**
 * DeepSeek reads PDFs, but on a different shape to Claude: the file is uploaded
 * to the Files API first (which parses it and bills per page), then referenced
 * by id. It also has no JSON-schema response format — only `json_object`, which
 * guarantees valid JSON but enforces no shape — so the schema is imposed with a
 * strict tool call and validated again here before anything is trusted.
 */
export class DeepSeekProvider implements ExtractionProvider {
  readonly name = 'deepseek'
  readonly model = DEEPSEEK_MODEL

  isConfigured() {
    return Boolean(process.env.DEEPSEEK_API_KEY)
  }

  supportsPdf() {
    return true
  }

  private key() {
    const key = process.env.DEEPSEEK_API_KEY
    if (!key) throw new Error('DEEPSEEK_API_KEY is not set.')
    return key
  }

  /**
   * Upload with rich_layout_recognition so charts and figures survive in place.
   * text_recognition drops them, and an MIS deck is mostly tables and charts.
   */
  private async uploadDocument(
    base64: string,
    fileName: string,
    mimeType: string | null | undefined,
  ): Promise<{ fileId: string }> {
    const bytes = Buffer.from(base64, 'base64')
    const form = new FormData()
    // The docs require purpose to be sent before the file field.
    form.append('purpose', 'rich_layout_recognition')
    form.append(
      'file',
      new Blob([new Uint8Array(bytes)], { type: mimeType || 'application/pdf' }),
      fileName,
    )

    const res = await fetch(`${BASE_URL}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key()}` },
      body: form,
    })

    const body = (await res.json().catch(() => null)) as
      | { id?: string; error?: { message?: string } }
      | null

    if (!res.ok || !body?.id) {
      throw new Error(
        `DeepSeek could not parse that document (${res.status}): ${
          body?.error?.message ?? 'no file id returned'
        }`,
      )
    }
    return { fileId: body.id }
  }

  async extract(input: ExtractionInput): Promise<ExtractionOutcome> {
    const inputDefs = input.definitions.filter((d) => !d.is_derived)
    const zodSchema = buildExtractionSchema(inputDefs.map((d) => d.key))
    const jsonSchema = z.toJSONSchema(zodSchema, { target: 'draft-7' }) as Record<
      string,
      unknown
    >

    const notes: string[] = []
    let parsePages = 0

    const instruction =
      `Extract the monthly MIS from "${input.fileName}" following the rules in your ` +
      `instructions, and return it by calling ${TOOL_NAME}. Check for a unit-scale note ` +
      `(for example "₹ in Lakhs") before reading any figure.`

    let userContent: unknown
    if (input.kind === 'pdf') {
      if (!input.base64) throw new Error('PDF content missing')
      const { fileId } = await this.uploadDocument(
        input.base64,
        input.fileName,
        input.mimeType,
      )
      // Pages are not reported back, so bill-estimate from size: ~60 KB/page is
      // a rough but deliberately conservative figure for a text PDF.
      parsePages = Math.max(1, Math.round(Buffer.from(input.base64, 'base64').length / 60_000))
      notes.push('Document parsed by DeepSeek before extraction.')
      userContent = [
        { type: 'file', file_id: fileId },
        { type: 'text', text: instruction },
      ]
    } else {
      userContent = `<document name="${input.fileName}">\n${input.text ?? ''}\n</document>\n\n${instruction}`
    }

    const body = {
      model: DEEPSEEK_MODEL,
      messages: [
        {
          role: 'system',
          content: buildSystemPrompt(inputDefs, input.companyName, input.businessModel),
        },
        { role: 'user', content: userContent },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: TOOL_NAME,
            description: 'Return the extracted monthly MIS figures.',
            strict: true,
            parameters: jsonSchema,
          },
        },
      ],
      tool_choice: { type: 'function', function: { name: TOOL_NAME } },
      max_tokens: 16000,
      // Deterministic extraction: the docs recommend 0.0 for this kind of work.
      temperature: 0,
    }

    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.key()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    const payload = (await res.json().catch(() => null)) as ChatResponse | null
    if (!res.ok) {
      throw new Error(
        `DeepSeek returned ${res.status}: ${payload?.error?.message ?? 'unknown error'}`,
      )
    }

    const choice = payload?.choices?.[0]
    const call = choice?.message?.tool_calls?.find((c) => c.function?.name === TOOL_NAME)
    // Fall back to the message body: a model that answers in prose rather than
    // calling the tool still usually returns the JSON.
    const rawJson = call?.function?.arguments ?? choice?.message?.content ?? ''

    if (!rawJson.trim()) {
      throw new Error('DeepSeek returned an empty response.')
    }
    if (choice?.finish_reason === 'length') {
      throw new Error('DeepSeek hit the output limit before finishing the extraction.')
    }

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(stripFence(rawJson))
    } catch {
      throw new Error('DeepSeek returned output that was not valid JSON.')
    }

    // No schema is enforced server-side, so validate before trusting any of it.
    const validated = zodSchema.safeParse(parsedJson)
    if (!validated.success) {
      const first = validated.error.issues[0]
      throw new Error(
        `DeepSeek returned figures in an unexpected shape (${first?.path.join('.') || 'root'}: ${
          first?.message ?? 'invalid'
        }).`,
      )
    }

    const inputTokens = payload?.usage?.prompt_tokens ?? 0
    const outputTokens = payload?.usage?.completion_tokens ?? 0

    return {
      result: validated.data as ExtractionResult,
      model: DEEPSEEK_MODEL,
      inputTokens,
      outputTokens,
      costUsd:
        (inputTokens / 1_000_000) * INPUT_PER_MTOK +
        (outputTokens / 1_000_000) * OUTPUT_PER_MTOK +
        parsePages * PARSE_PER_PAGE,
      notes,
    }
  }

  /**
   * Every month the document carries, for backfilling history.
   *
   * Spreadsheets go through as text — a years-wide grid is a table we can
   * already read exactly, and paying per page to re-discover it would be
   * waste. PDFs are the other case the portfolio actually contains: investor
   * updates whose history lives in a rendered income-statement table, which
   * only survives the Files API's layout parse. Those are short, a handful of
   * pages rather than a years-wide grid, so the per-page cost is small.
   */
  async extractHistory(input: ExtractionInput): Promise<HistoryOutcome> {
    const inputDefs = input.definitions.filter((d) => !d.is_derived)
    const zodSchema = buildHistorySchema(inputDefs.map((d) => d.key))
    const jsonSchema = z.toJSONSchema(zodSchema, { target: 'draft-7' }) as Record<
      string,
      unknown
    >

    const instruction =
      `Extract every month of MIS history from "${input.fileName}" following the rules ` +
      `in your instructions, and return it by calling ${TOOL_NAME}. Find the unit-scale ` +
      `note (for example "₹ in Lakhs") before reading any figure, and skip any ` +
      `total, budget or quarter column.`

    const notes: string[] = []
    let parsePages = 0
    let user: unknown

    if (input.kind === 'pdf') {
      if (!input.base64) throw new Error('PDF content missing')
      const { fileId } = await this.uploadDocument(
        input.base64,
        input.fileName,
        input.mimeType,
      )
      parsePages = Math.max(1, Math.round(Buffer.from(input.base64, 'base64').length / 60_000))
      notes.push('Document parsed by DeepSeek before extraction.')
      user = [
        { type: 'file', file_id: fileId },
        { type: 'text', text: instruction },
      ]
    } else {
      user = `<document name="${input.fileName}">\n${input.text ?? ''}\n</document>\n\n${instruction}`
    }

    const { json, inputTokens, outputTokens } = await this.callTool({
      system: buildHistorySystemPrompt(inputDefs, input.companyName, input.businessModel),
      user,
      jsonSchema,
      description: 'Return the extracted monthly MIS history.',
      maxTokens: 32000,
    })

    const validated = zodSchema.safeParse(json)
    if (!validated.success) {
      const first = validated.error.issues[0]
      throw new Error(
        `DeepSeek returned history in an unexpected shape (${first?.path.join('.') || 'root'}: ${
          first?.message ?? 'invalid'
        }).`,
      )
    }

    return {
      result: validated.data as HistoryResult,
      model: DEEPSEEK_MODEL,
      inputTokens,
      outputTokens,
      costUsd:
        (inputTokens / 1_000_000) * INPUT_PER_MTOK +
        (outputTokens / 1_000_000) * OUTPUT_PER_MTOK +
        parsePages * PARSE_PER_PAGE,
      notes,
    }
  }

  /** One strict tool call, parsed and returned as unvalidated JSON. */
  private async callTool(opts: {
    system: string
    user: unknown
    jsonSchema: Record<string, unknown>
    description: string
    maxTokens: number
  }): Promise<{ json: unknown; inputTokens: number; outputTokens: number }> {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.key()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: [
          { role: 'system', content: opts.system },
          { role: 'user', content: opts.user },
        ],
        tools: [
          {
            type: 'function',
            function: {
              name: TOOL_NAME,
              description: opts.description,
              strict: true,
              parameters: opts.jsonSchema,
            },
          },
        ],
        tool_choice: { type: 'function', function: { name: TOOL_NAME } },
        max_tokens: opts.maxTokens,
        temperature: 0,
      }),
    })

    const payload = (await res.json().catch(() => null)) as ChatResponse | null
    if (!res.ok) {
      throw new Error(
        `DeepSeek returned ${res.status}: ${payload?.error?.message ?? 'unknown error'}`,
      )
    }

    const choice = payload?.choices?.[0]
    const call = choice?.message?.tool_calls?.find((c) => c.function?.name === TOOL_NAME)
    const rawJson = call?.function?.arguments ?? choice?.message?.content ?? ''

    if (!rawJson.trim()) throw new Error('DeepSeek returned an empty response.')
    if (choice?.finish_reason === 'length') {
      throw new Error(
        'DeepSeek hit the output limit before finishing. Narrow the sheet or the month range.',
      )
    }

    let json: unknown
    try {
      json = JSON.parse(stripFence(rawJson))
    } catch {
      throw new Error('DeepSeek returned output that was not valid JSON.')
    }

    return {
      json,
      inputTokens: payload?.usage?.prompt_tokens ?? 0,
      outputTokens: payload?.usage?.completion_tokens ?? 0,
    }
  }
}

/** Some models wrap JSON in a markdown fence even when asked not to. */
function stripFence(s: string): string {
  const t = s.trim()
  if (!t.startsWith('```')) return t
  return t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
}
