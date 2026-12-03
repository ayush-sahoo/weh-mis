'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser, isWeh } from '@/lib/auth'

export type AdminState = { error?: string; notice?: string; ok?: boolean }

const MODELS = ['d2c', 'saas', 'marketplace', 'lending', 'other'] as const
const STATUSES = ['active', 'exited', 'written_off'] as const

function slugify(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Add a portfolio company. */
export async function createCompany(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can add a company.' }

  const name = String(formData.get('name') ?? '').trim()
  if (name.length < 2) return { error: 'Give the company a name.' }

  const model = String(formData.get('business_model') ?? 'other')
  if (!MODELS.includes(model as (typeof MODELS)[number])) {
    return { error: 'Pick a business model.' }
  }

  const monthRaw = String(formData.get('first_cheque_date') ?? '').trim()
  const firstCheque = /^\d{4}-\d{2}$/.test(monthRaw) ? `${monthRaw}-01` : null

  const supabase = await createClient()

  // Slug is derived, so make it unique rather than failing on a near-duplicate.
  const base = slugify(name) || 'company'
  let slug = base
  for (let i = 2; i < 30; i++) {
    const { data: clash } = await supabase
      .from('organizations')
      .select('id')
      .eq('slug', slug)
      .maybeSingle()
    if (!clash) break
    slug = `${base}-${i}`
  }

  const { error } = await supabase.from('organizations').insert({
    name,
    slug,
    business_model: model,
    sector: String(formData.get('sector') ?? '').trim() || null,
    fund: String(formData.get('fund') ?? '').trim() || null,
    website: String(formData.get('website') ?? '').trim() || null,
    first_cheque_date: firstCheque,
  })

  if (error) return { error: error.message }

  revalidatePath('/portfolio')
  return { ok: true, notice: `${name} added.` }
}

/** Change a company's details, including marking it exited. */
export async function updateCompany(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can edit a company.' }

  const orgId = String(formData.get('org_id') ?? '')
  if (!orgId) return { error: 'Missing company.' }

  const model = String(formData.get('business_model') ?? '')
  const status = String(formData.get('status') ?? '')
  if (!MODELS.includes(model as (typeof MODELS)[number])) {
    return { error: 'Pick a business model.' }
  }
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) {
    return { error: 'Pick a status.' }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('organizations')
    .update({
      business_model: model,
      status,
      sector: String(formData.get('sector') ?? '').trim() || null,
      fund: String(formData.get('fund') ?? '').trim() || null,
    })
    .eq('id', orgId)

  if (error) return { error: error.message }

  revalidatePath('/portfolio')
  return { ok: true, notice: 'Company updated.' }
}

/**
 * Record an invite. The founder is not created here — there is no
 * service_role key in this project by design. They sign in with a magic link
 * from the normal login page, and the signup trigger claims this invite,
 * setting their role and linking them to the company.
 */
export async function inviteUser(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can invite people.' }

  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const role = String(formData.get('role') ?? 'founder')
  const orgId = String(formData.get('org_id') ?? '')
  const title = String(formData.get('title') ?? '').trim()

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { error: 'That does not look like an email address.' }
  }
  if (role === 'founder' && !orgId) {
    return { error: 'A founder needs a company.' }
  }
  if (role !== 'founder' && role !== 'weh_member' && role !== 'weh_admin') {
    return { error: 'Pick a role.' }
  }

  const supabase = await createClient()

  // Already signed up? Then link them directly instead of leaving an invite
  // that will never be claimed.
  const { data: existing } = await supabase
    .from('profiles')
    .select('user_id, role')
    .eq('email', email)
    .maybeSingle()

  if (existing) {
    if (role === 'founder' && orgId) {
      const { error } = await supabase
        .from('memberships')
        .upsert(
          { user_id: existing.user_id, org_id: orgId, title: title || 'Founder' },
          { onConflict: 'user_id,org_id' },
        )
      if (error) return { error: error.message }
      return { ok: true, notice: `${email} already had an account and is now linked.` }
    }
    return { ok: true, notice: `${email} already has an account.` }
  }

  // Plain insert, not upsert: the uniqueness rule is a partial index on
  // lower(email) for unaccepted invites, which no onConflict target matches.
  // A clash is a real condition to report, not something to overwrite.
  const { error } = await supabase.from('invites').insert({
    email,
    org_id: role === 'founder' ? orgId : null,
    role,
    title: title || null,
    invited_by: user.id,
  })

  if (error) {
    // The unique index only covers open invites, so a clash means one is
    // already waiting for this address.
    if (error.code === '23505') {
      return { error: 'There is already an open invite for that address.' }
    }
    return { error: error.message }
  }

  return {
    ok: true,
    notice:
      `Invite recorded for ${email}. They sign in at the login page with ` +
      `"Email me a sign-in link" — the account is created and linked on first sign-in.`,
  }
}

export async function revokeInvite(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const user = await getSessionUser()
  if (!user) return { error: 'Your session expired.' }
  if (!isWeh(user.role)) return { error: 'Only the WEH team can revoke an invite.' }

  const id = String(formData.get('invite_id') ?? '')
  const supabase = await createClient()
  const { error } = await supabase.from('invites').delete().eq('id', id)
  if (error) return { error: error.message }

  return { ok: true, notice: 'Invite revoked.' }
}
