'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser, isWeh } from '@/lib/auth'

export type ReviewState = { error?: string; ok?: boolean }

/**
 * Save every edited figure in one pass. Values the reviewer touched lose the
 * model's confidence and provenance, because a human now owns them.
 */
export async function saveMetrics(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }

  const periodId = String(formData.get('period_id') ?? '')
  if (!periodId) return { error: 'Missing period.' }

  const supabase = await createClient()
  const { data: existing } = await supabase
    .from('mis_metrics')
    .select('metric_key, value')
    .eq('period_id', periodId)

  const before = new Map((existing ?? []).map((m) => [m.metric_key as string, Number(m.value)]))

  const upserts: Record<string, unknown>[] = []
  const deletes: string[] = []

  for (const [field, rawValue] of formData.entries()) {
    if (!field.startsWith('metric:')) continue
    const key = field.slice('metric:'.length)
    const raw = String(rawValue).trim()

    if (raw === '') {
      if (before.has(key)) deletes.push(key)
      continue
    }

    const value = Number(raw.replace(/[, ₹]/g, ''))
    if (!Number.isFinite(value)) return { error: `"${raw}" is not a number.` }

    // Untouched values keep their extraction provenance.
    if (before.has(key) && before.get(key) === value) continue

    upserts.push({
      period_id: periodId,
      metric_key: key,
      value,
      confidence: null,
      source_page: null,
      source_quote: null,
      is_flagged: false,
      edited_by: user.id,
    })
  }

  if (deletes.length) {
    await supabase
      .from('mis_metrics')
      .delete()
      .eq('period_id', periodId)
      .in('metric_key', deletes)
  }

  if (upserts.length) {
    const { error } = await supabase
      .from('mis_metrics')
      .upsert(upserts, { onConflict: 'period_id,metric_key' })
    if (error) return { error: error.message }
  }

  return { ok: true }
}

/** Approve a period. WEH only — enforced again by a database trigger. */
export async function approvePeriod(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can approve a month.' }

  const periodId = String(formData.get('period_id') ?? '')
  if (!periodId) return { error: 'Missing period.' }

  const supabase = await createClient()

  const { data: metrics } = await supabase
    .from('mis_metrics')
    .select('metric_key')
    .eq('period_id', periodId)

  if (!metrics?.some((m) => m.metric_key === 'revenue_net')) {
    return {
      error: 'Net revenue is missing. Fill it in before approving — every margin depends on it.',
    }
  }

  const { error } = await supabase
    .from('mis_periods')
    .update({
      status: 'approved',
      approved_by: user.id,
      approved_at: new Date().toISOString(),
    })
    .eq('id', periodId)

  if (error) return { error: error.message }

  revalidatePath('/portfolio')
  revalidatePath('/portfolio/review')
  revalidatePath(`/portfolio/review/${periodId}`)
  return { ok: true }
}

/** Send a period back without deleting what was extracted. */
export async function reopenPeriod(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can reopen a month.' }

  const periodId = String(formData.get('period_id') ?? '')
  const supabase = await createClient()
  const { error } = await supabase
    .from('mis_periods')
    .update({ status: 'needs_review', approved_by: null, approved_at: null })
    .eq('id', periodId)

  if (error) return { error: error.message }
  revalidatePath('/portfolio')
  revalidatePath('/portfolio/review')
  return { ok: true }
}

/**
 * Approve every month a company still has waiting, in one pass.
 *
 * Deliberately scoped to one company rather than the whole queue: a backfill
 * drops hundreds of months in at once, and clicking through them one at a time
 * is not review, it is attrition. Approving a company's history is still a
 * decision a WEH person makes per company, with that company's source file and
 * provenance notes in front of them.
 *
 * Months with no net revenue are left behind rather than waved through — every
 * margin in the portal divides by it.
 */
export async function approveCompanyBacklog(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can approve months.' }

  const orgId = String(formData.get('org_id') ?? '')
  if (!orgId) return { error: 'Missing company.' }

  const supabase = await createClient()

  const { data: waiting, error: loadError } = await supabase
    .from('mis_periods')
    .select('id, mis_metrics(metric_key)')
    .eq('org_id', orgId)
    .neq('status', 'approved')

  if (loadError) return { error: loadError.message }
  if (!waiting?.length) return { ok: true }

  const ready = waiting
    .filter((p) => {
      const metrics = Array.isArray(p.mis_metrics) ? p.mis_metrics : []
      return metrics.some((m) => m.metric_key === 'revenue_net')
    })
    .map((p) => p.id)

  const skipped = waiting.length - ready.length

  if (ready.length) {
    const { error } = await supabase
      .from('mis_periods')
      .update({
        status: 'approved',
        approved_by: user.id,
        approved_at: new Date().toISOString(),
      })
      .in('id', ready)
    if (error) return { error: error.message }
  }

  revalidatePath('/portfolio')
  revalidatePath('/portfolio/review')
  revalidatePath('/portfolio/compare')

  if (skipped) {
    return {
      error: `Approved ${ready.length}. Left ${skipped} without net revenue — open those and fill it in.`,
    }
  }
  return { ok: true }
}
