import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export type UserRole = 'weh_admin' | 'weh_member' | 'founder'

export type SessionUser = {
  id: string
  email: string | null
  fullName: string | null
  role: UserRole
  orgIds: string[]
}

/** The real authorization boundary — proxy.ts only does the optimistic check. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('user_id', user.id)
    .single()

  const { data: memberships } = await supabase.from('memberships').select('org_id')

  return {
    id: user.id,
    email: user.email ?? null,
    fullName: profile?.full_name ?? null,
    role: (profile?.role as UserRole) ?? 'founder',
    orgIds: (memberships ?? []).map((m) => m.org_id as string),
  }
}

export function isWeh(role: UserRole) {
  return role === 'weh_admin' || role === 'weh_member'
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  return user
}

/** Gate for the WEH portal. */
export async function requireWeh(): Promise<SessionUser> {
  const user = await requireUser()
  if (!isWeh(user.role)) redirect('/company')
  return user
}

/** Gate for the founder portal. A WEH user viewing it is sent to their own. */
export async function requireFounder(): Promise<SessionUser> {
  const user = await requireUser()
  if (isWeh(user.role)) redirect('/portfolio')
  return user
}

export async function requireWehAdmin(): Promise<SessionUser> {
  const user = await requireUser()
  if (user.role !== 'weh_admin') redirect('/portfolio')
  return user
}
