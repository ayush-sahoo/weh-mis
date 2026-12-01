export type EnrichmentTarget = {
  name?: string | null
  firstName?: string | null
  lastName?: string | null
  company?: string | null
  title?: string | null
  linkedinUrl?: string | null
  email?: string | null
}

export type EnrichedPerson = {
  name: string | null
  title: string | null
  company: string | null
  linkedinUrl: string | null
  city: string | null
  country: string | null
  email: string | null
  personalEmails: string[]
  phone: string | null
  /** True when phones were requested and will arrive on the webhook later. */
  phonePending: boolean
}

export type EnrichmentOutcome = {
  status: 'complete' | 'partial' | 'not_found' | 'failed'
  person: EnrichedPerson | null
  creditsEstimated: number
  error?: string
  raw?: unknown
}

export interface EnrichmentProvider {
  readonly name: string
  isConfigured(): boolean
  /** Credits this lookup will cost, shown to the user before they spend them. */
  estimateCredits(opts: { withPhone: boolean }): number
  enrich(
    target: EnrichmentTarget,
    opts: { withPhone: boolean; webhookUrl?: string; requestId: string },
  ): Promise<EnrichmentOutcome>
}
