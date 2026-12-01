import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { connection } from 'next/server'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!

/**
 * Supabase client for server components, server actions and route handlers.
 * Next 16 removed synchronous `cookies()`, so this must be awaited.
 */
export async function createClient() {
  // Supabase reads the clock for token expiry, which Cache Components refuses to
  // prerender. Marking request-time here covers every caller in one place.
  await connection()
  const cookieStore = await cookies()

  return createServerClient(URL, KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          // Called from a server component, where cookies are read-only.
          // The sign-in action and proxy.ts do the real writing.
        }
      },
    },
  })
}

/**
 * Service-role client. Bypasses RLS — only for contexts with no user session,
 * i.e. the Apollo phone webhook. Never import this into a component.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY
  if (!secret) {
    throw new Error(
      'SUPABASE_SECRET_KEY is not set. Get it from the Supabase dashboard ' +
        '(Project Settings -> API Keys) and add it to .env.local.',
    )
  }
  return createServerClient(URL, secret, {
    cookies: { getAll: () => [], setAll: () => {} },
  })
}
