import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * This module decides which company's financials a founder is shown, so its
 * fallback behaviour is a security property and not a convenience.
 *
 * The safety argument is that the candidate list arrives through row-level
 * security and therefore already holds only this user's own companies. A slug
 * belonging to anyone else simply is not in it, so `?org=` can be trusted. The
 * cases below pin that argument down: an unknown slug must fall back to the
 * user's own first company and must never resolve to the slug that was asked
 * for.
 */

const select = vi.fn()
const order = vi.fn()
const from = vi.fn(() => ({ select }))
const createClient = vi.fn(async () => ({ from }))

vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClient() }))

const { orgParam, resolveFounderOrg } = await import('./founder-org')

const MINE = [
  { id: 'id-jar', name: 'Jar', slug: 'jar' },
  { id: 'id-noto', name: 'Noto', slug: 'noto' },
]

/** What the organizations query returns, after RLS has filtered it. */
function given(data: unknown) {
  order.mockReturnValue(Promise.resolve({ data }))
  select.mockReturnValue({ order })
}

beforeEach(() => {
  vi.clearAllMocks()
  from.mockReturnValue({ select })
})

describe('resolveFounderOrg', () => {
  it('returns the requested company when it is one of the founder’s own', async () => {
    given(MINE)
    const { org, orgs } = await resolveFounderOrg('noto')
    expect(org?.slug).toBe('noto')
    expect(orgs).toHaveLength(2)
  })

  it('falls back to the first company when no slug is given', async () => {
    given(MINE)
    const { org } = await resolveFounderOrg()
    expect(org?.slug).toBe('jar')
  })

  it('falls back rather than resolving a company the founder cannot see', async () => {
    // 'magma' is a real portfolio company but not this founder's. RLS keeps it
    // out of the list, so the lookup must miss and fall back — never return a
    // stub carrying the requested slug, and never return null, which would
    // render the "not linked to a company" empty state to someone who is.
    given(MINE)
    const { org } = await resolveFounderOrg('magma')
    expect(org?.slug).toBe('jar')
    expect(org?.slug).not.toBe('magma')
  })

  it('ignores a slug that does not exist at all', async () => {
    given(MINE)
    const { org } = await resolveFounderOrg('../../etc/passwd')
    expect(org?.slug).toBe('jar')
  })

  it('treats an empty slug as no selection', async () => {
    // `?org=` with nothing after it reaches here as an empty string.
    given(MINE)
    const { org } = await resolveFounderOrg('')
    expect(org?.slug).toBe('jar')
  })

  it('returns a null company for a founder linked to none', async () => {
    given([])
    const { org, orgs } = await resolveFounderOrg()
    expect(org).toBeNull()
    expect(orgs).toEqual([])
  })

  it('returns a null company when the query itself returns nothing', async () => {
    // PostgREST hands back data: null on an error. Treated as "no companies"
    // rather than crashing the page.
    given(null)
    const { org, orgs } = await resolveFounderOrg('jar')
    expect(org).toBeNull()
    expect(orgs).toEqual([])
  })

  it('asks only for the columns the picker needs', async () => {
    // Not select('*'): this list is rendered in a dropdown, and widening it
    // widens what a page leaks if one is ever serialised to the client.
    given(MINE)
    await resolveFounderOrg()
    expect(select).toHaveBeenCalledWith('id, name, slug')
    expect(from).toHaveBeenCalledWith('organizations')
  })
})

describe('orgParam', () => {
  it('reads a single value', () => {
    expect(orgParam({ org: 'noto' })).toBe('noto')
  })

  it('returns undefined when absent', () => {
    expect(orgParam({})).toBeUndefined()
    expect(orgParam({ org: undefined })).toBeUndefined()
  })

  it('refuses a repeated parameter instead of picking one', () => {
    // `?org=jar&org=magma` arrives as an array. Picking an element would mean
    // choosing which company someone meant; falling back is the honest answer.
    expect(orgParam({ org: ['jar', 'magma'] })).toBeUndefined()
    expect(orgParam({ org: [] })).toBeUndefined()
  })

  it('passes other parameters by without interfering', () => {
    expect(orgParam({ month: '2026-09', org: 'jar' })).toBe('jar')
    expect(orgParam({ month: '2026-09' })).toBeUndefined()
  })
})
