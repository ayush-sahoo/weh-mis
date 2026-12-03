import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/shell'
import {
  CompanyAdmin,
  type AdminInvite,
  type AdminOrg,
} from '@/components/company-admin'

export const instant = false

type MembershipRow = {
  title: string | null
  profiles: { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null
}

export default async function CompaniesPage() {
  const supabase = await createClient()

  const [{ data: orgsRaw }, { data: invitesRaw }] = await Promise.all([
    supabase
      .from('organizations')
      .select(
        'id, name, slug, business_model, sector, fund, status, first_cheque_date, memberships(title, profiles:user_id(full_name, email))',
      )
      .order('name'),
    supabase
      .from('invites')
      .select('id, email, role, title, created_at, organizations(name)')
      .is('accepted_at', null)
      .order('created_at', { ascending: false }),
  ])

  const orgs: AdminOrg[] = (orgsRaw ?? []).map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    business_model: o.business_model,
    sector: o.sector,
    fund: o.fund,
    status: o.status,
    first_cheque_date: o.first_cheque_date,
    members: ((o.memberships ?? []) as MembershipRow[]).map((m) => {
      const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
      return { name: p?.full_name || p?.email || 'Unknown', title: m.title }
    }),
  }))

  const invites: AdminInvite[] = (invitesRaw ?? []).map((i) => {
    const org = Array.isArray(i.organizations) ? i.organizations[0] : i.organizations
    return {
      id: i.id,
      email: i.email,
      role: i.role,
      title: i.title,
      orgName: org?.name ?? null,
      created_at: i.created_at,
    }
  })

  return (
    <>
      <PageHeader
        title="Companies & access"
        subtitle="Add portfolio companies, set their business model, and invite founders."
      />
      <CompanyAdmin orgs={orgs} invites={invites} />
    </>
  )
}
