import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { SubmitForm } from '@/components/submit-form'
import { Card, CardBody } from '@/components/ui/card'

export const instant = false

export default async function SubmitPage() {
  const supabase = await createClient()
  const { data: orgs } = await supabase.from('organizations').select('id, name').order('name')
  const org = orgs?.[0]

  if (!org) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm text-fg-muted">
            Your account is not linked to a company yet.
          </p>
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
      <div className="max-w-2xl">
        <SubmitForm orgId={org.id} reviewHref={(id) => `/company/history#${id}`} />
      </div>
    </>
  )
}
