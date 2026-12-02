import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Card, CardBody } from '@/components/ui/card'
import { BulkUpload, type OrgOption } from '@/components/bulk-upload'
import { extractionConfigured } from '@/lib/extraction/extract'

export const instant = false

export default async function BulkUploadPage() {
  const supabase = await createClient()
  const { data: orgs } = await supabase
    .from('organizations')
    .select('id, name, slug')
    .order('name')

  const configured = extractionConfigured()

  return (
    <>
      <PageHeader
        title="Bulk upload"
        subtitle="Send a whole month of MIS in one go. Each file is read separately and staged for review."
      />

      {!configured ? (
        <Card className="mb-4 border-warn/40 bg-warn-soft">
          <CardBody className="py-3">
            <p className="text-sm text-warn">
              No extraction provider is configured, so documents cannot be read. Set
              DEEPSEEK_API_KEY or ANTHROPIC_API_KEY and reload.
            </p>
          </CardBody>
        </Card>
      ) : null}

      <BulkUpload orgs={(orgs ?? []) as OrgOption[]} />
    </>
  )
}
