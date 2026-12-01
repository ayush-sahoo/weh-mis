import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

/** Public: never touched by session handling. */
function isPublic(pathname: string) {
  return (
    pathname === '/login' ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/api/webhooks/')
  )
}

/**
 * Next 16 renamed the `middleware` convention to `proxy`. Runs on the nodejs
 * runtime; the edge runtime is not supported here.
 *
 * Public routes return immediately without constructing a Supabase client. That
 * matters on the sign-in action: refreshing a session that does not exist yet
 * emits cookie deletions that race the action's own Set-Cookie, and the browser
 * ends up with no session at all.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  if (isPublic(pathname)) return NextResponse.next()

  const { response, user } = await updateSession(request)

  if (!user) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = `?next=${encodeURIComponent(pathname + search)}`
    return NextResponse.redirect(url)
  }

  return response
}

export const config = {
  matcher: [
    // Everything except static assets. The webhook and auth routes are handled
    // by isPublic() above so they still get a pass-through response.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
