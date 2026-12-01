import { redirect } from 'next/navigation'
import { getSessionUser, isWeh } from '@/lib/auth'

// Reads the session at request time, so it cannot prerender into the static
// shell. Everything behind this login is session-dependent, so blocking is
// the right trade rather than streaming an empty shell.
export const instant = false


/**
 * Role router. The proxy only knows signed-in vs not; the split between the
 * two portals happens here, where a database read is appropriate.
 */
export default async function Home() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  redirect(isWeh(user.role) ? '/portfolio' : '/company')
}
