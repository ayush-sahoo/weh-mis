import type {
  EnrichedPerson,
  EnrichmentOutcome,
  EnrichmentProvider,
  EnrichmentTarget,
} from './provider'

const ENDPOINT = 'https://api.apollo.io/api/v1/people/match'

// Apollo's published pricing: 1 credit for the match (demographics + work
// email), +8 to reveal a mobile number.
const MATCH_CREDITS = 1
const PHONE_CREDITS = 8

type ApolloPerson = {
  name?: string
  first_name?: string
  last_name?: string
  title?: string
  linkedin_url?: string
  city?: string
  country?: string
  email?: string
  personal_emails?: string[]
  phone_numbers?: { sanitized_number?: string; raw_number?: string }[]
  organization?: { name?: string }
}

function splitName(target: EnrichmentTarget) {
  if (target.firstName || target.lastName) {
    return { first_name: target.firstName ?? undefined, last_name: target.lastName ?? undefined }
  }
  const parts = (target.name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length < 2) return { name: target.name ?? undefined }
  return { first_name: parts[0], last_name: parts.slice(1).join(' ') }
}

function toPerson(p: ApolloPerson, phoneRequested: boolean): EnrichedPerson {
  const phone =
    p.phone_numbers?.[0]?.sanitized_number ?? p.phone_numbers?.[0]?.raw_number ?? null
  return {
    name: p.name ?? [p.first_name, p.last_name].filter(Boolean).join(' ') ?? null,
    title: p.title ?? null,
    company: p.organization?.name ?? null,
    linkedinUrl: p.linkedin_url ?? null,
    city: p.city ?? null,
    country: p.country ?? null,
    email: p.email && !p.email.includes('email_not_unlocked') ? p.email : null,
    personalEmails: p.personal_emails ?? [],
    phone,
    phonePending: phoneRequested && !phone,
  }
}

export class ApolloProvider implements EnrichmentProvider {
  readonly name = 'apollo'

  isConfigured() {
    return Boolean(process.env.APOLLO_API_KEY)
  }

  estimateCredits({ withPhone }: { withPhone: boolean }) {
    return MATCH_CREDITS + (withPhone ? PHONE_CREDITS : 0)
  }

  async enrich(
    target: EnrichmentTarget,
    opts: { withPhone: boolean; webhookUrl?: string; requestId: string },
  ): Promise<EnrichmentOutcome> {
    const creditsEstimated = this.estimateCredits({ withPhone: opts.withPhone })

    if (!this.isConfigured()) {
      return {
        status: 'failed',
        person: null,
        creditsEstimated: 0,
        error:
          'APOLLO_API_KEY is not set. Add it from Apollo → Settings → Integrations → API Keys.',
      }
    }

    // Apollo delivers phone numbers asynchronously and rejects the request
    // without somewhere to send them.
    if (opts.withPhone && !opts.webhookUrl) {
      return {
        status: 'failed',
        person: null,
        creditsEstimated: 0,
        error:
          'A publicly reachable webhook URL is required to reveal phone numbers. ' +
          'Set NEXT_PUBLIC_APP_URL to the deployed domain.',
      }
    }

    const body: Record<string, unknown> = {
      ...splitName(target),
      reveal_personal_emails: true,
      reveal_phone_number: opts.withPhone,
    }
    if (target.linkedinUrl) body.linkedin_url = target.linkedinUrl
    if (target.company) body.organization_name = target.company
    if (target.email) body.email = target.email
    if (opts.withPhone && opts.webhookUrl) body.webhook_url = opts.webhookUrl

    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          'x-api-key': process.env.APOLLO_API_KEY!,
        },
        body: JSON.stringify(body),
      })

      const raw = await res.json().catch(() => null)

      if (res.status === 429) {
        return {
          status: 'failed',
          person: null,
          creditsEstimated: 0,
          error: 'Apollo rate limit reached. Try again shortly.',
          raw,
        }
      }
      if (!res.ok) {
        return {
          status: 'failed',
          person: null,
          creditsEstimated: 0,
          error: `Apollo returned ${res.status}.`,
          raw,
        }
      }

      const person = (raw as { person?: ApolloPerson } | null)?.person
      if (!person) {
        // No match at all. Apollo does not charge for this.
        return { status: 'not_found', person: null, creditsEstimated: 0, raw }
      }

      const mapped = toPerson(person, opts.withPhone)

      // Apollo often returns a thin record — a name and a city, no way to reach
      // them. That is not a result, and Apollo only charges when it actually
      // returns contact data, so it must not be recorded as a credit spent.
      const hasContact = Boolean(
        mapped.email || mapped.personalEmails.length > 0 || mapped.phone,
      )
      if (!hasContact && !mapped.phonePending) {
        return { status: 'not_found', person: mapped, creditsEstimated: 0, raw }
      }

      return {
        status: mapped.phonePending ? 'partial' : 'complete',
        person: mapped,
        creditsEstimated,
        raw,
      }
    } catch (e) {
      return {
        status: 'failed',
        person: null,
        creditsEstimated: 0,
        error: e instanceof Error ? e.message : 'Network error calling Apollo',
      }
    }
  }
}

export const enrichmentProvider: EnrichmentProvider = new ApolloProvider()
