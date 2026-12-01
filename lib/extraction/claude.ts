import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { buildExtractionSchema, buildSystemPrompt, type ExtractionResult } from './schema'
import { buildContentBlocks } from './documents'
import type { ExtractionInput, ExtractionOutcome, ExtractionProvider } from './provider'

export const CLAUDE_MODEL = 'claude-opus-5-5'

// Opus 5.5 list price, USD per million tokens.
const INPUT_PER_MTOK = 4
const OUTPUT_PER_MTOK = 20

/**
 * Reads PDFs natively as document blocks and enforces the schema with
 * structured outputs, so the response cannot come back malformed.
 */
export class ClaudeProvider implements ExtractionProvider {
  readonly name = 'claude'
  readonly model = CLAUDE_MODEL

  isConfigured() {
    return Boolean(process.env.ANTHROPIC_API_KEY)
  }

  supportsPdf() {
    return true
  }

  async extract(input: ExtractionInput): Promise<ExtractionOutcome> {
    const inputDefs = input.definitions.filter((d) => !d.is_derived)
    const schema = buildExtractionSchema(inputDefs.map((d) => d.key))
    const client = new Anthropic()

    const response = await client.messages.parse({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      system: buildSystemPrompt(inputDefs, input.companyName, input.businessModel),
      messages: [
        {
          role: 'user',
          content: buildContentBlocks(
            input.kind,
            { base64: input.base64, text: input.text },
            input.fileName,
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
      model: CLAUDE_MODEL,
      inputTokens,
      outputTokens,
      costUsd:
        (inputTokens / 1_000_000) * INPUT_PER_MTOK +
        (outputTokens / 1_000_000) * OUTPUT_PER_MTOK,
    }
  }
}
