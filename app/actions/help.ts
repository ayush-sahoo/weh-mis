'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser, isWeh } from '@/lib/auth'
import { enrichmentProvider } from '@/lib/enrichment/apollo'
import { escapeHtml, sendEmail } from '@/lib/email/send'

export type HelpState = { error?: string; ok?: boolean; notice?: string }

function appUrl() {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  if (explicit) return explicit
  // On Vercel this is set automatically, so the Apollo webhook URL is correct
  // on the first deploy without having to know the domain in advance.
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (vercel) return `https://${vercel}`
  return 'http://localhost:3000'
}

/**
 * Where Apollo posts a revealed phone number.
 *
 * `token` is our own shared secret, checked inside the route handler. The
 * Vercel bypass solves a different problem: deployment protection sits in
 * front of the function, and Apollo cannot sign in to Vercel, so without it
 * the callback is turned away before any of our code runs. It is only set
 * when the project actually has protection enabled.
 */
function apolloWebhookUrl(ref: string) {
  const url = new URL('/api/webhooks/apollo', appUrl())
  url.searchParams.set('token', process.env.APOLLO_WEBHOOK_SECRET ?? '')
  url.searchParams.set('ref', ref)

  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  if (bypass) url.searchParams.set('x-vercel-protection-bypass', bypass)

  return url.toString()
}

/** Founder raises an ask. Saved first, emailed second — mail is best effort. */
export async function createHelpRequest(
  _prev: HelpState,
  formData: FormData,
): Promise<HelpState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }

  const orgId = String(formData.get('org_id') ?? '')
  const subject = String(formData.get('subject') ?? '').trim()
  const type = String(formData.get('type') ?? 'intro')
  const context = String(formData.get('context') ?? '').trim()
  const urgency = String(formData.get('urgency') ?? 'normal')

  if (!orgId) return { error: 'No company selected.' }
  if (subject.length < 4) return { error: 'Give the request a short subject.' }
  if (!isWeh(user.role) && !user.orgIds.includes(orgId)) {
    return { error: 'You cannot raise a request for that company.' }
  }

  const supabase = await createClient()

  // Via RPC: founders may insert but cannot SELECT this table, and a plain
  // insert...returning needs both. The function hands back only the new id.
  const { data: newId, error } = await supabase.rpc('create_help_request', {
    p_org_id: orgId,
    p_type: type,
    p_subject: subject,
    p_context: context || null,
    p_urgency: urgency,
    p_target_name: String(formData.get('target_name') ?? '').trim() || null,
    p_target_company: String(formData.get('target_company') ?? '').trim() || null,
    p_target_title: String(formData.get('target_title') ?? '').trim() || null,
    p_target_linkedin_url: String(formData.get('target_linkedin_url') ?? '').trim() || null,
  })

  if (error || !newId) return { error: error?.message ?? 'Could not save the request.' }
  const inserted = { id: newId as string }

  const { data: org } = await supabase
    .from('organizations')
    .select('name')
    .eq('id', orgId)
    .single()

  const target = String(formData.get('target_name') ?? '').trim()
  const notify = await sendEmail({
    to: process.env.WEH_NOTIFY_EMAIL ?? 'partners@wehventures.com',
    subject: `[${org?.name ?? 'Portfolio'}] ${subject}`,
    replyTo: user.email ?? undefined,
    html: `
      <p><strong>${escapeHtml(org?.name ?? 'A portfolio company')}</strong> asked for help.</p>
      <p><strong>${escapeHtml(subject)}</strong></p>
      <p>Type: ${escapeHtml(type)} &middot; Urgency: ${escapeHtml(urgency)}</p>
      ${target ? `<p>Who they want to reach: ${escapeHtml(target)}${
        formData.get('target_company') ? ` at ${escapeHtml(String(formData.get('target_company')))}` : ''
      }</p>` : ''}
      ${context ? `<p>${escapeHtml(context).replace(/\n/g, '<br>')}</p>` : ''}
      <p><a href="${appUrl()}/portfolio/help/${inserted.id}">Open the request</a></p>
      <p style="color:#888;font-size:12px">Raised by ${escapeHtml(user.fullName ?? user.email ?? '')}</p>
    `,
  })

  // Not revalidating /company/help: re-rendering the page we are on remounts
  // the form and drops the confirmation the founder needs to see.
  revalidatePath('/portfolio/help')

  return {
    ok: true,
    notice: notify.sent
      ? 'Sent to the WEH team.'
      : 'Saved. Email notification is not configured yet, so mention it to the team directly.',
  }
}

/** Credits are money, so the cap is checked before anything is spent. */
async function creditsUsedThisMonth(): Promise<number> {
  const supabase = await createClient()
  const since = new Date()
  since.setUTCDate(1)
  since.setUTCHours(0, 0, 0, 0)

  const { data } = await supabase
    .from('enrichment_results')
    .select('credits_estimated, credits_charged')
    .gte('created_at', since.toISOString())

  return (data ?? []).reduce(
    (sum, r) => sum + Number(r.credits_charged ?? r.credits_estimated ?? 0),
    0,
  )
}

export async function enrichContact(
  _prev: HelpState,
  formData: FormData,
): Promise<HelpState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can look up contacts.' }

  const requestId = String(formData.get('request_id') ?? '')
  const withPhone = String(formData.get('with_phone') ?? '') === 'yes'
  if (!requestId) return { error: 'Missing request.' }

  const supabase = await createClient()
  const { data: request } = await supabase
    .from('help_requests')
    .select('id, target_name, target_company, target_title, target_linkedin_url')
    .eq('id', requestId)
    .maybeSingle()

  if (!request) return { error: 'That request no longer exists.' }
  if (!request.target_name && !request.target_linkedin_url) {
    return { error: 'This request does not name a person to look up.' }
  }

  const estimate = enrichmentProvider.estimateCredits({ withPhone })
  const cap = Number(process.env.APOLLO_MONTHLY_CREDIT_CAP ?? 400)
  const used = await creditsUsedThisMonth()

  if (used + estimate > cap) {
    return {
      error:
        `This lookup would take the month past the ${cap}-credit cap ` +
        `(${used} used). Raise APOLLO_MONTHLY_CREDIT_CAP or wait for the reset.`,
    }
  }

  const { data: pending } = await supabase
    .from('enrichment_results')
    .insert({
      help_request_id: requestId,
      provider: enrichmentProvider.name,
      status: 'pending',
      requested_phone: withPhone,
      credits_estimated: estimate,
      requested_by: user.id,
    })
    .select('id')
    .single()

  const outcome = await enrichmentProvider.enrich(
    {
      name: request.target_name,
      company: request.target_company,
      title: request.target_title,
      linkedinUrl: request.target_linkedin_url,
    },
    {
      withPhone,
      // Apollo posts phone numbers back here, keyed by the row id.
      webhookUrl: withPhone ? apolloWebhookUrl(pending?.id ?? '') : undefined,
      requestId,
    },
  )

  if (pending) {
    await supabase
      .from('enrichment_results')
      .update({
        status: outcome.status === 'failed' ? 'failed' : outcome.status,
        person: outcome.person as unknown as Record<string, unknown> | null,
        email: outcome.person?.email ?? null,
        personal_emails: outcome.person?.personalEmails ?? null,
        phone: outcome.person?.phone ?? null,
        // Apollo does not charge for a miss.
        credits_charged: outcome.status === 'not_found' ? 0 : outcome.creditsEstimated,
        raw: (outcome.raw ?? null) as Record<string, unknown> | null,
        error: outcome.error ?? null,
      })
      .eq('id', pending.id)
  }

  await supabase
    .from('help_requests')
    .update({ status: 'in_progress', assigned_to: user.id })
    .eq('id', requestId)
    .eq('status', 'new')

  revalidatePath(`/portfolio/help/${requestId}`)

  if (outcome.status === 'failed') return { error: outcome.error ?? 'Lookup failed.' }
  if (outcome.status === 'not_found') {
    return {
      ok: true,
      notice: outcome.person
        ? `Apollo matched a record${outcome.person.name ? ` for ${outcome.person.name}` : ''} but returned no way to reach them. No credits charged.`
        : 'Apollo had no match. No credits charged.',
    }
  }
  if (outcome.status === 'partial') {
    return {
      ok: true,
      notice: `Found them. The mobile number is delivered separately and will appear here shortly (${outcome.creditsEstimated} credits).`,
    }
  }
  return { ok: true, notice: `Found them (${outcome.creditsEstimated} credits).` }
}

/** Resolve a request, choosing explicitly what the founder gets to see. */
export async function resolveHelpRequest(
  _prev: HelpState,
  formData: FormData,
): Promise<HelpState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can resolve a request.' }

  const requestId = String(formData.get('request_id') ?? '')
  const status = String(formData.get('status') ?? 'resolved')
  const resolutionNote = String(formData.get('resolution_note') ?? '').trim()
  const sharedWithFounder = String(formData.get('shared_with_founder') ?? '').trim()

  const supabase = await createClient()
  const { error } = await supabase
    .from('help_requests')
    .update({
      status,
      shared_with_founder: sharedWithFounder || null,
      assigned_to: user.id,
    })
    .eq('id', requestId)

  if (error) return { error: error.message }

  // The internal note lives in a WEH-only table, out of founders' reach.
  const { error: noteError } = await supabase.from('help_request_notes').upsert(
    { help_request_id: requestId, note: resolutionNote || null, author: user.id },
    { onConflict: 'help_request_id' },
  )
  if (noteError) return { error: noteError.message }

  revalidatePath('/portfolio/help')
  revalidatePath(`/portfolio/help/${requestId}`)
  revalidatePath('/company/help')
  return { ok: true, notice: 'Request updated.' }
}
