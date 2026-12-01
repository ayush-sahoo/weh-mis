import { redirect } from 'next/navigation'
import { LoginForm } from '@/components/login-form'
import { getSessionUser, isWeh } from '@/lib/auth'

// Reads the session at request time, so it cannot prerender into the static
// shell. Everything behind this login is session-dependent, so blocking is
// the right trade rather than streaming an empty shell.
export const instant = false


export default async function LoginPage(props: PageProps<'/login'>) {
  // Signed-in users do not need the form. Handled here rather than in the proxy
  // so that public routes never construct a Supabase client.
  const existing = await getSessionUser()
  if (existing) redirect(isWeh(existing.role) ? '/portfolio' : '/company')

  const params = await props.searchParams
  const nextRaw = params.next
  const next = typeof nextRaw === 'string' && nextRaw.startsWith('/') ? nextRaw : '/'
  const linkExpired = params.error === 'link_expired'

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <div className="mb-5 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-[13px] font-bold text-accent-fg">
              W
            </div>
            <span className="text-sm font-semibold tracking-tight">WEH Ventures</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Portfolio MIS</h1>
          <p className="mt-1.5 text-sm text-fg-muted">
            Founders submit monthly reporting here. The WEH team sees portfolio analytics.
            One sign-in for both.
          </p>
        </div>

        {linkExpired ? (
          <p
            role="alert"
            className="mb-4 rounded-md bg-warn-soft px-3 py-2 text-xs text-warn"
          >
            That sign-in link has expired. Request a new one below.
          </p>
        ) : null}

        <LoginForm next={next} />

        <p className="mt-8 text-[11px] leading-relaxed text-fg-subtle">
          Trouble signing in? Email{' '}
          <span className="text-fg-muted">partners@wehventures.com</span>.
        </p>
      </div>
    </main>
  )
}
