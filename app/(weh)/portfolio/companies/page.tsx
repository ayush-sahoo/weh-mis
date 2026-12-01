import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody } from '@/components/ui/card'
import { BUSINESS_MODEL_LABELS, formatMonth } from '@/lib/utils'

export const instant = false

export default async function CompaniesPage() {
  const supabase = await createClient()

  const { data: orgs } = await supabase
    .from('organizations')
    .select('*, memberships(user_id, title, profiles:user_id(full_name, email))')
    .order('name')

  return (
    <>
      <PageHeader
        title="Companies"
        subtitle="Portfolio companies and the founders who can sign in."
      />

      <div className="space-y-2">
        {(orgs ?? []).map((o) => {
          const members = Array.isArray(o.memberships) ? o.memberships : []
          return (
            <Card key={o.id}>
              <CardBody className="flex flex-wrap items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/portfolio/${o.slug}`}
                    className="text-sm font-medium hover:text-accent hover:underline"
                  >
                    {o.name}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge tone="accent">{BUSINESS_MODEL_LABELS[o.business_model]}</Badge>
                    {o.sector ? (
                      <span className="text-[11px] text-fg-subtle">{o.sector}</span>
                    ) : null}
                    {o.fund ? (
                      <span className="text-[11px] text-fg-subtle">· {o.fund}</span>
                    ) : null}
                    {o.status !== 'active' ? (
                      <Badge tone="neutral">{String(o.status).replace('_', ' ')}</Badge>
                    ) : null}
                    {o.first_cheque_date ? (
                      <span className="text-[11px] text-fg-subtle">
                        · first cheque {formatMonth(o.first_cheque_date)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="text-right text-xs">
                  {members.length ? (
                    members.map((m: { user_id: string; title: string | null; profiles: { full_name?: string; email?: string } | { full_name?: string; email?: string }[] | null }) => {
                      const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
                      return (
                        <p key={m.user_id} className="text-fg-muted">
                          {p?.full_name ?? p?.email ?? 'Unknown'}
                          {m.title ? (
                            <span className="text-fg-subtle"> · {m.title}</span>
                          ) : null}
                        </p>
                      )
                    })
                  ) : (
                    <p className="text-fg-subtle">No founder linked yet</p>
                  )}
                </div>
              </CardBody>
            </Card>
          )
        })}
      </div>

      <Card className="mt-5">
        <CardBody>
          <h2 className="mb-1.5 text-sm font-semibold">Adding a company or founder</h2>
          <p className="text-xs leading-relaxed text-fg-muted">
            Companies and founder logins are created in Supabase for now — invite the user
            under Authentication, then add a row to <code>memberships</code> linking them to
            the company. A screen for this is the obvious next addition.
          </p>
        </CardBody>
      </Card>
    </>
  )
}
