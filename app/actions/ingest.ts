'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser, isWeh } from '@/lib/auth'
import { extractFromDocument, extractionConfigured } from '@/lib/extraction/extract'
import {
  csvToText,
  kindFromFile,
  spreadsheetToText,
  MAX_PDF_BYTES,
  type DocumentKind,
} from '@/lib/extraction/documents'
import type { MetricDefinition } from '@/lib/extraction/schema'

export type IngestState = {
  error?: string
  periodId?: string
  warnings?: string[]
}

function monthFromHint(value: string | null | undefined): string | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})/.exec(value.trim())
  if (!m) return null
  return `${m[1]}-${m[2]}-01`
}

async function loadContext(orgId: string) {
  const supabase = await createClient()
  const { data: org, error } = await supabase
    .from('organizations')
    .select('id, name, slug, business_model')
    .eq('id', orgId)
    .single()
  if (error || !org) throw new Error('That company is not available to you.')

  const { data: defs } = await supabase
    .from('metric_definitions')
    .select('key, label, category, unit, is_core, is_derived, description, display_order')
    .or(`business_models.eq.{},business_models.cs.{${org.business_model}}`)
    .order('display_order')

  return { org, defs: (defs ?? []) as MetricDefinition[] }
}

/** Form-bound wrapper for useActionState. */
export async function ingestDocument(
  _prev: IngestState,
  formData: FormData,
): Promise<IngestState> {
  return ingestDocumentFile(formData)
}

/**
 * Upload a PDF / spreadsheet / CSV, read it, and stage the result for review.
 * Nothing reaches analytics here: the period lands as needs_review.
 *
 * Called directly, one file per request, by the bulk uploader. That is not a
 * stylistic choice: a Vercel function caps the request body at 4.5 MB, so a
 * batch of MIS packs cannot be sent in a single call.
 */
export async function ingestDocumentFile(formData: FormData): Promise<IngestState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired. Sign in again.' }

  const file = formData.get('file')
  const orgId = String(formData.get('org_id') ?? '')
  const periodHint = monthFromHint(String(formData.get('period_month') ?? ''))

  if (!(file instanceof File) || !file.size) return { error: 'Choose a file to upload.' }
  if (!orgId) return { error: 'No company selected.' }
  if (!isWeh(user.role) && !user.orgIds.includes(orgId)) {
    return { error: 'You cannot submit for that company.' }
  }
  if (!extractionConfigured()) {
    return {
      error:
        'Document reading is not configured yet: set ANTHROPIC_API_KEY or ' +
        'DEEPSEEK_API_KEY. The file can still be uploaded, but a reviewer will ' +
        'have to key the numbers in.',
    }
  }

  const kind: DocumentKind = kindFromFile(file.name, file.type)
  if (kind === 'pdf' && file.size > MAX_PDF_BYTES) {
    return { error: 'That PDF is over 30 MB. Split it or export a smaller version.' }
  }

  const supabase = await createClient()
  const bytes = await file.arrayBuffer()

  // 1. Keep the original. Even a failed read leaves the source on file.
  const stamp = periodHint ?? new Date().toISOString().slice(0, 10)
  const safeName = file.name.replace(/[^\w.\-]+/g, '_').slice(0, 120)
  const path = `${orgId}/${stamp}/${Date.now()}-${safeName}`

  const { error: uploadError } = await supabase.storage
    .from('mis-documents')
    .upload(path, bytes, { contentType: file.type || 'application/octet-stream' })

  if (uploadError) return { error: `Upload failed: ${uploadError.message}` }

  const { data: doc, error: docError } = await supabase
    .from('documents')
    .insert({
      org_id: orgId,
      period_hint: periodHint,
      storage_path: path,
      file_name: file.name,
      mime_type: file.type || null,
      kind,
      size_bytes: file.size,
      uploaded_by: user.id,
      status: 'parsing',
    })
    .select('id')
    .single()

  if (docError || !doc) return { error: `Could not record the document: ${docError?.message}` }

  try {
    const { org, defs } = await loadContext(orgId)

    const payload =
      kind === 'pdf'
        ? { base64: Buffer.from(bytes).toString('base64') }
        : kind === 'xlsx'
          ? { text: spreadsheetToText(bytes) }
          : { text: csvToText(new TextDecoder().decode(bytes)) }

    const outcome = await extractFromDocument({
      kind,
      ...payload,
      fileName: file.name,
      mimeType: file.type || null,
      companyName: org.name,
      businessModel: org.business_model,
      definitions: defs,
    })

    const periodId = await persistExtraction({
      orgId,
      userId: user.id,
      documentId: doc.id,
      periodHint,
      outcome,
    })

    await supabase.from('documents').update({ status: 'parsed' }).eq('id', doc.id)
    revalidatePath('/portfolio/review')
    revalidatePath('/company')

    return { periodId, warnings: outcome.result.warnings }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    await supabase
      .from('documents')
      .update({ status: 'failed', error: message })
      .eq('id', doc.id)
    // The document stays in the queue with its error rather than vanishing.
    return { error: `Could not read that document: ${message}` }
  }
}

/** A pasted update — the "brief" path, for founders who just write a few lines. */
export async function ingestBrief(
  _prev: IngestState,
  formData: FormData,
): Promise<IngestState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired. Sign in again.' }

  const text = String(formData.get('brief') ?? '').trim()
  const orgId = String(formData.get('org_id') ?? '')
  const periodHint = monthFromHint(String(formData.get('period_month') ?? ''))

  if (text.length < 20) return { error: 'Write a little more so the figures can be read.' }
  if (!orgId) return { error: 'No company selected.' }
  if (!isWeh(user.role) && !user.orgIds.includes(orgId)) {
    return { error: 'You cannot submit for that company.' }
  }
  if (!extractionConfigured()) {
    return {
      error:
        'Document reading is not configured yet: set ANTHROPIC_API_KEY or DEEPSEEK_API_KEY.',
    }
  }

  const supabase = await createClient()
  const stamp = periodHint ?? new Date().toISOString().slice(0, 10)
  const path = `${orgId}/${stamp}/${Date.now()}-brief.txt`

  await supabase.storage
    .from('mis-documents')
    .upload(path, new TextEncoder().encode(text), { contentType: 'text/plain' })

  const { data: doc, error: docError } = await supabase
    .from('documents')
    .insert({
      org_id: orgId,
      period_hint: periodHint,
      storage_path: path,
      file_name: 'Pasted update.txt',
      mime_type: 'text/plain',
      kind: 'text',
      size_bytes: text.length,
      uploaded_by: user.id,
      status: 'parsing',
    })
    .select('id')
    .single()

  if (docError || !doc) return { error: `Could not record the update: ${docError?.message}` }

  try {
    const { org, defs } = await loadContext(orgId)
    const outcome = await extractFromDocument({
      kind: 'text',
      text,
      fileName: 'Pasted update',
      companyName: org.name,
      businessModel: org.business_model,
      definitions: defs,
    })

    const periodId = await persistExtraction({
      orgId,
      userId: user.id,
      documentId: doc.id,
      periodHint,
      outcome,
    })

    await supabase.from('documents').update({ status: 'parsed' }).eq('id', doc.id)
    revalidatePath('/portfolio/review')
    revalidatePath('/company')
    return { periodId, warnings: outcome.result.warnings }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    await supabase.from('documents').update({ status: 'failed', error: message }).eq('id', doc.id)
    return { error: `Could not read that update: ${message}` }
  }
}

async function persistExtraction(opts: {
  orgId: string
  userId: string
  documentId: string
  periodHint: string | null
  outcome: Awaited<ReturnType<typeof extractFromDocument>>
}): Promise<string> {
  const supabase = await createClient()
  const { outcome } = opts

  const month =
    monthFromHint(outcome.result.period_month) ??
    opts.periodHint ??
    (() => {
      // Default to the month just gone — MIS arrives in arrears.
      const d = new Date()
      d.setUTCDate(1)
      d.setUTCMonth(d.getUTCMonth() - 1)
      return d.toISOString().slice(0, 10)
    })()

  const { data: existing } = await supabase
    .from('mis_periods')
    .select('id, status')
    .eq('org_id', opts.orgId)
    .eq('period_month', month)
    .maybeSingle()

  if (existing?.status === 'approved') {
    throw new Error(
      `${month.slice(0, 7)} has already been approved. Ask WEH to reopen it before resubmitting.`,
    )
  }

  let periodId = existing?.id as string | undefined

  if (!periodId) {
    const { data: created, error } = await supabase
      .from('mis_periods')
      .insert({
        org_id: opts.orgId,
        period_month: month,
        status: 'needs_review',
        source_document_id: opts.documentId,
        submitted_by: opts.userId,
      })
      .select('id')
      .single()
    if (error || !created) throw new Error(error?.message ?? 'Could not create the period')
    periodId = created.id
  } else {
    await supabase
      .from('mis_periods')
      .update({
        status: 'needs_review',
        source_document_id: opts.documentId,
        submitted_by: opts.userId,
      })
      .eq('id', periodId)
  }

  const rows = outcome.result.metrics
    .filter((m) => m.value !== null && Number.isFinite(m.value))
    .map((m) => ({
      period_id: periodId!,
      metric_key: m.key,
      value: m.value,
      confidence: m.confidence,
      source_page: m.source_page,
      source_quote: m.source_quote,
      is_flagged: m.confidence < 0.7,
    }))

  if (rows.length) {
    const { error } = await supabase
      .from('mis_metrics')
      .upsert(rows, { onConflict: 'period_id,metric_key' })
    if (error) throw new Error(`Could not save the figures: ${error.message}`)
  }

  await supabase.from('extraction_runs').insert({
    document_id: opts.documentId,
    period_id: periodId,
    model: opts.outcome.model,
    status: 'succeeded',
    input_tokens: outcome.inputTokens,
    output_tokens: outcome.outputTokens,
    cost_usd: outcome.costUsd,
    raw_response: outcome.result as unknown as Record<string, unknown>,
    finished_at: new Date().toISOString(),
  })

  return periodId!
}
