import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import {
  buildExtractionSchema,
  buildSystemPrompt,
  type ExtractionResult,
  type MetricDefinition,
} from './schema'
import { buildContentBlocks, type DocumentKind } from './documents'

export const EXTRACTION_MODEL = 'claude-opus-5-5'

// Opus 5.5 list price, USD per million tokens.
const INPUT_PER_MTOK = 4
const OUTPUT_PER_MTOK = 20

export type ExtractionOutcome = {
  result: ExtractionResult
  inputTokens: number
  outputTokens: number
  costUsd: number
}

export function anthropicConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY)
}

export async function extractFromDocument(opts: {
  kind: DocumentKind
  base64?: string
  text?: string
  fileName: string
  companyName: string
  businessModel: string
  definitions: MetricDefinition[]
}): Promise<ExtractionOutcome> {
  if (!anthropicConfigured()) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set, so documents cannot be read automatically. ' +
        'Add it to .env.local, or enter this month manually.',
    )
  }

  // Derived metrics are computed in SQL, so never ask the model for them.
  const inputDefs = opts.definitions.filter((d) => !d.is_derived)
  const schema = buildExtractionSchema(inputDefs.map((d) => d.key))

  const client = new Anthropic()

  const response = await client.messages.parse({
    model: EXTRACTION_MODEL,
    max_tokens: 16000,
    system: buildSystemPrompt(inputDefs, opts.companyName, opts.businessModel),
    messages: [
      {
        role: 'user',
        content: buildContentBlocks(
          opts.kind,
          { base64: opts.base64, text: opts.text },
          opts.fileName,
        ),
      },
    ],
    output_config: { format: zodOutputFormat(schema) },
  })

  const parsed = response.parsed_output as ExtractionResult | null
  if (!parsed) {
    throw new Error('The model returned a response that did not match the expected shape.')
  }

  const inputTokens = response.usage.input_tokens ?? 0
  const outputTokens = response.usage.output_tokens ?? 0

  return {
    result: parsed,
    inputTokens,
    outputTokens,
    costUsd:
      (inputTokens / 1_000_000) * INPUT_PER_MTOK +
      (outputTokens / 1_000_000) * OUTPUT_PER_MTOK,
  }
}

/**
 * A scale the model could not identify is the highest-risk outcome, so it is
 * surfaced as a warning rather than silently accepted.
 */
export function scaleWarning(result: ExtractionResult): string | null {
  if (result.detected_unit_scale === 'unknown') {
    return 'The unit scale could not be determined. Check every currency figure against the document before approving.'
  }
  if (result.detected_unit_scale !== 'absolute') {
    return `Figures were stated in ${result.detected_unit_scale} and have been converted to absolute values. Spot-check one before approving.`
  }
  return null
}
