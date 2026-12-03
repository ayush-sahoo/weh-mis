import { PageHeader } from '@/components/shell'
import { SubmitForm } from '@/components/submit-form'
import { CompanyPicker } from '@/components/company-picker'
import { Card, CardBody } from '@/components/ui/card'
import { orgParam, resolveFounderOrg } from '@/lib/founder-org'

export const instant = false

export default async function SubmitPage(props: PageProps<'/company/submit'>) {
  const { orgs, org } = await resolveFounderOrg(orgParam(await props.searchParams))

  if (!org) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm text-fg-muted">Your account is not linked to a company yet.</p>
        </CardBody>
      </Card>
    )
  }

  return (
    <>
      <PageHeader
        title="Submit MIS"
        subtitle="Send whatever format you already keep. The figures are read out and staged for WEH to check."
      />
      <div className="max-w-2xl space-y-3">
        {orgs.length > 1 ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2.5">
            <p className="text-xs text-fg-muted">
              Submitting for <span className="font-medium text-fg">{org.name}</span>
            </p>
            <CompanyPicker orgs={orgs} current={org.slug} />
          </div>
        ) : null}

        {/* Keyed so switching company resets the form rather than carrying a
            half-filled month across to a different company. */}
        <SubmitForm key={org.id} orgId={org.id} orgSlug={org.slug} />
      </div>
    </>
  )
}
