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
 * Sessionless client for the Apollo phone webhook, which arrives with no user.
 *
 * Deliberately the publishable key, not the service-role key. This reaches
 * Postgres as `anon` and so can do nothing on its own: RLS denies it every
 * table. Its one capability is the apollo_apply_phone function, which checks
 * the shared secret before writing. A service-role key here would bypass all
 * RLS for the sake of a single column update, so anything that read the
 * environment would hold unrestricted access to the database.
 */
export function createWebhookClient() {
  return createServerClient(URL, KEY, {
    cookies: { getAll: () => [], setAll: () => {} },
  })
}
