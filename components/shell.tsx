import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { SessionUser } from '@/lib/auth'
import { NavLinks, type NavItem } from '@/components/nav-links'

export type { NavItem }

export function Shell({
  user,
  nav,
  navRoots,
  scopeLabel,
  children,
}: {
  user: SessionUser
  nav: NavItem[]
  navRoots: string[]
  scopeLabel: string
  children: ReactNode
}) {
  const initials =
    (user.fullName ?? user.email ?? '?')
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join('') || '?'

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-xs font-bold text-accent-fg">
              W
            </div>
            <span className="hidden text-sm font-semibold tracking-tight sm:inline">
              WEH Ventures
            </span>
          </Link>

          <span className="hidden h-5 w-px bg-border sm:block" />
          <span className="hidden text-xs text-fg-muted sm:inline">{scopeLabel}</span>

          <NavLinks items={nav} roots={navRoots} />

          <div className="flex shrink-0 items-center gap-2 border-l border-border pl-3">
            <div
              title={user.email ?? undefined}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-[10px] font-semibold text-fg-muted"
            >
              {initials}
            </div>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="text-xs text-fg-subtle transition-colors hover:text-fg"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-fg-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function StatTile({
  label,
  value,
  foot,
  tone,
}: {
  label: string
  value: ReactNode
  foot?: ReactNode
  tone?: 'good' | 'warn' | 'bad'
}) {
  const valueColor =
    tone === 'good'
      ? 'text-good'
      : tone === 'warn'
        ? 'text-warn'
        : tone === 'bad'
          ? 'text-bad'
          : 'text-fg'
  return (
    <div className="rounded-lg border border-border bg-surface px-3.5 py-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{label}</p>
      <p className={cn('tnum mt-1.5 text-xl font-semibold tracking-tight', valueColor)}>
        {value}
      </p>
      {foot ? <p className="mt-1 text-xs text-fg-muted">{foot}</p> : null}
    </div>
  )
}
