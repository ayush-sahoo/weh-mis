import { NextResponse, type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createWebhookClient } from '@/lib/supabase/server'

/**
 * Apollo delivers revealed phone numbers out of band rather than in the match
 * response, so this endpoint receives them and attaches them to the row that
 * asked. Public by necessity, hence the shared-secret check.
 */

function secretMatches(provided: string | null): boolean {
  const expected = process.env.APOLLO_WEBHOOK_SECRET
  if (!expected || !provided) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** Apollo's payload shape varies; dig for the first usable number. */
function extractPhone(payload: unknown): string | null {
  const seen = new Set<unknown>()
  const walk = (node: unknown): string | null => {
    if (!node || typeof node !== 'object' || seen.has(node)) return null
    seen.add(node)

    if (Array.isArray(node)) {
      for (const item of node) {
        const found = walk(item)
        if (found) return found
      }
      return null
    }

    const obj = node as Record<string, unknown>
    const numbers = obj.phone_numbers
    if (Array.isArray(numbers)) {
      for (const n of numbers) {
        if (n && typeof n === 'object') {
          const rec = n as Record<string, unknown>
          const value = rec.sanitized_number ?? rec.raw_number ?? rec.number
          if (typeof value === 'string' && value.trim()) return value.trim()
        } else if (typeof n === 'string' && n.trim()) {
          return n.trim()
        }
      }
    }
    for (const key of ['sanitized_number', 'raw_number', 'phone', 'mobile']) {
      const value = obj[key]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    for (const value of Object.values(obj)) {
      const found = walk(value)
      if (found) return found
    }
    return null
  }
  return walk(payload)
}

export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')
  const ref = request.nextUrl.searchParams.get('ref')

  if (!secretMatches(token)) {
    // Deliberately vague: this endpoint is reachable by anyone.
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  if (!ref) {
    return NextResponse.json({ ok: false, reason: 'missing ref' }, { status: 400 })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ ok: false, reason: 'invalid json' }, { status: 400 })
  }

  const phone = extractPhone(payload)
  const supabase = createWebhookClient()

  // This client is `anon` and can touch nothing directly. The function is the
  // only thing it may call, and it re-checks the same secret server-side, so
  // the token is verified twice over: here, and inside the database.
  const { data, error } = await supabase.rpc('apollo_apply_phone', {
    p_ref: ref,
    p_secret: process.env.APOLLO_WEBHOOK_SECRET ?? '',
    p_phone: phone,
    p_payload: payload as Record<string, unknown>,
  })

  if (error) {
    console.error('[apollo-webhook] apply failed:', error.message)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  if (data === false) {
    // A number was paid for and has nowhere to go; say so rather than 200.
    console.error('[apollo-webhook] no enrichment row matched ref', ref)
    return NextResponse.json({ ok: false, reason: 'unknown ref' }, { status: 404 })
  }

  return NextResponse.json({ ok: true, phone: Boolean(phone) })
}
