import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireWeh } from '@/lib/auth'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { ReviewEditor, type EditableMetric } from '@/components/review-editor'
import { formatMonth } from '@/lib/utils'
import { num } from '@/lib/metrics/types'

export const instant = false

export default async function ReviewPeriodPage(
  props: PageProps<'/portfolio/review/[periodId]'>,
) {
  const { periodId } = await props.params
  const user = await requireWeh()
  const supabase = await createClient()

  const { data: period } = await supabase
    .from('mis_periods')
    .select('*, organizations(id, name, slug, business_model), documents(id, file_name, kind, storage_path)')
    .eq('id', periodId)
    .maybeSingle()

  if (!period) notFound()

  const org = Array.isArray(period.organizations) ? period.organizations[0] : period.organizations
  const doc = Array.isArray(period.documents) ? period.documents[0] : period.documents

  const [{ data: defs }, { data: values }, { data: run }] = await Promise.all([
    supabase
      .from('metric_definitions')
      .select('key, label, unit, description, is_core, is_derived, display_order')
      .eq('is_derived', false)
      .or(`business_models.eq.{},business_models.cs.{${org?.business_model ?? 'other'}}`)
      .order('display_order'),
    supabase
      .from('mis_metrics')
      .select('metric_key, value, confidence, source_page, source_quote, edited_by')
      .eq('period_id', periodId),
    supabase
      .from('extraction_runs')
      .select('model, cost_usd, input_tokens, output_tokens, raw_response')
      .eq('period_id', periodId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const byKey = new Map((values ?? []).map((v) => [v.metric_key as string, v]))

  const metrics: EditableMetric[] = (defs ?? []).map((d) => {
    const v = byKey.get(d.key)
    return {
      key: d.key,
      label: d.label,
      unit: d.unit,
      description: d.description,
      isCore: d.is_core,
      value: v ? num(v.value) : null,
      confidence: v ? num(v.confidence) : null,
      sourcePage: v?.source_page ?? null,
      sourceQuote: v?.source_quote ?? null,
      edited: Boolean(v?.edited_by),
    }
  })

  // Short-lived link so a reviewer can open the source beside the figures.
  let docUrl: string | null = null
  if (doc?.storage_path) {
    const { data } = await supabase.storage
      .from('mis-documents')
      .createSignedUrl(doc.storage_path, 60 * 30)
    docUrl = data?.signedUrl ?? null
  }

  const raw = run?.raw_response as
    | { warnings?: string[]; detected_unit_scale?: string; detected_currency?: string }
    | null

  return (
    <>
      <PageHeader
        title={`${org?.name ?? 'Company'} — ${formatMonth(period.period_month)}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={period.status === 'approved' ? 'good' : 'warn'}>
              {String(period.status).replace('_', ' ')}
            </Badge>
            {doc ? (
              <span className="text-sm text-fg-muted">from {doc.file_name}</span>
            ) : (
              <span className="text-sm text-fg-muted">entered manually</span>
            )}
          </span>
        }
        action={
          <div className="flex gap-2">
            {docUrl ? (
              <a
                href={docUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-accent-strong underline-offset-2 hover:underline"
              >
                Open source document ↗
              </a>
            ) : null}
            <Link href="/portfolio/review" className="text-xs text-fg-muted hover:text-fg">
              ← Queue
            </Link>
          </div>
        }
      />

      {raw?.detected_unit_scale && raw.detected_unit_scale !== 'absolute' ? (
        <Card className="mb-4 border-warn/40 bg-warn-soft">
          <CardBody className="py-3">
            <p className="text-sm text-warn">
              {raw.detected_unit_scale === 'unknown'
                ? 'The unit scale could not be determined. Check every currency figure against the document before approving.'
                : `Figures were stated in ${raw.detected_unit_scale} and converted to absolute rupees. Spot-check one before approving.`}
            </p>
          </CardBody>
        </Card>
      ) : null}

      {raw?.warnings?.length ? (
        <Card className="mb-4">
          <CardHeader title="Flagged while reading" />
          <CardBody>
            <ul className="space-y-1 text-xs text-fg-muted">
              {raw.warnings.map((w, i) => (
                <li key={i}>· {w}</li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <ReviewEditor
        periodId={periodId}
        metrics={metrics}
        canApprove={Boolean(user)}
        alreadyApproved={period.status === 'approved'}
      />

      {run ? (
        <p className="mt-4 text-[11px] text-fg-subtle">
          Read by {run.model} · {run.input_tokens?.toLocaleString()} in /{' '}
          {run.output_tokens?.toLocaleString()} out · $
          {Number(run.cost_usd ?? 0).toFixed(3)}
        </p>
      ) : null}
    </>
  )
}
