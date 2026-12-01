'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser, isWeh } from '@/lib/auth'

export type ReviewState = { error?: string; ok?: boolean }

/** Save a reviewer's correction. Clears the model's provenance for that cell. */
export async function saveMetric(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }

  const periodId = String(formData.get('period_id') ?? '')
  const key = String(formData.get('metric_key') ?? '')
  const raw = String(formData.get('value') ?? '').trim()

  if (!periodId || !key) return { error: 'Missing field.' }

  const supabase = await createClient()

  if (raw === '') {
    await supabase.from('mis_metrics').delete().eq('period_id', periodId).eq('metric_key', key)
    revalidatePath(`/portfolio/review/${periodId}`)
    return { ok: true }
  }

  const value = Number(raw.replace(/[, ₹]/g, ''))
  if (!Number.isFinite(value)) return { error: 'That is not a number.' }

  const { error } = await supabase.from('mis_metrics').upsert(
    {
      period_id: periodId,
      metric_key: key,
      value,
      // A human typed this, so model confidence and provenance no longer apply.
      confidence: null,
      source_page: null,
      source_quote: null,
      is_flagged: false,
      edited_by: user.id,
    },
    { onConflict: 'period_id,metric_key' },
  )

  if (error) return { error: error.message }
  return { ok: true }
}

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
