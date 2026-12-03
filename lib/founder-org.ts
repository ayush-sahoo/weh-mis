import { createClient } from '@/lib/supabase/server'

export type FounderOrg = { id: string; name: string; slug: string }

/**
 * Which company a founder is currently looking at.
 *
 * Most founders have exactly one, and for them this is invisible. Some have
 * two — a second company, or a co-founder who sits on another cap table — and
 * before this the founder pages quietly showed whichever sorted first, which
 * is worse than showing nothing.
 *
 * The list comes back through RLS, so it already holds only this user's own
 * companies. That is what makes the `?org=` parameter safe to trust: a slug
 * belonging to anyone else simply is not in the list, and the lookup falls
 * back to their first company rather than leaking a thing.
 */
export async function resolveFounderOrg(selectedSlug?: string) {
  const supabase = await createClient()

  const { data } = await supabase
    .from('organizations')
    .select('id, name, slug')
    .order('name')

  const orgs = (data ?? []) as FounderOrg[]
  const org = (selectedSlug ? orgs.find((o) => o.slug === selectedSlug) : null) ?? orgs[0] ?? null

  return { orgs, org }
}

/** Read `?org=` out of an awaited searchParams bag. */
export function orgParam(params: Record<string, string | string[] | undefined>) {
  const raw = params.org
  return typeof raw === 'string' ? raw : undefined
}
