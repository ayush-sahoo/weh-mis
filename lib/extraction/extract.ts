import { ClaudeProvider } from './claude'
import { DeepSeekProvider } from './deepseek'
import type { ExtractionInput, ExtractionOutcome, ExtractionProvider } from './provider'

export type { ExtractionInput, ExtractionOutcome, ExtractionProvider }

const PROVIDERS: Record<string, () => ExtractionProvider> = {
  claude: () => new ClaudeProvider(),
  deepseek: () => new DeepSeekProvider(),
}

/**
 * EXTRACTION_PROVIDER picks explicitly; otherwise whichever key is present
 * wins, so adding a key is enough to switch.
 */
export function getExtractionProvider(): ExtractionProvider | null {
  const named = process.env.EXTRACTION_PROVIDER?.toLowerCase().trim()
  if (named) {
    const factory = PROVIDERS[named]
    if (!factory) return null
    const provider = factory()
    return provider.isConfigured() ? provider : null
  }

  for (const factory of [PROVIDERS.claude, PROVIDERS.deepseek]) {
    const provider = factory()
    if (provider.isConfigured()) return provider
  }
  return null
}

export function extractionConfigured() {
  return getExtractionProvider() !== null
}

/** Human-readable name of whatever is configured, for error messages. */
export function configuredProviderName(): string | null {
  return getExtractionProvider()?.name ?? null
}

export async function extractFromDocument(input: ExtractionInput): Promise<ExtractionOutcome> {
  const provider = getExtractionProvider()
  if (!provider) {
    const named = process.env.EXTRACTION_PROVIDER
    throw new Error(
      named
        ? `EXTRACTION_PROVIDER is set to "${named}" but its API key is missing.`
        : 'No extraction provider is configured. Set ANTHROPIC_API_KEY or DEEPSEEK_API_KEY ' +
          'in .env.local, or enter this month manually.',
    )
  }

  if (input.kind === 'pdf' && !provider.supportsPdf()) {
    throw new Error(
      `${provider.name} cannot read PDFs directly. Upload the spreadsheet instead, ` +
        'or paste the figures as an update.',
    )
  }

  return provider.extract(input)
}

/** Re-exported so existing callers keep working. */
export { type ExtractionResult } from './schema'

export function scaleWarning(result: {
  detected_unit_scale: string
}): string | null {
  if (result.detected_unit_scale === 'unknown') {
    return 'The unit scale could not be determined. Check every currency figure against the document before approving.'
  }
  if (result.detected_unit_scale !== 'absolute') {
    return `Figures were stated in ${result.detected_unit_scale} and have been converted to absolute values. Spot-check one before approving.`
  }
  return null
}
