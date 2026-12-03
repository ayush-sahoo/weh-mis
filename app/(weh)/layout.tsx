import { requireWeh } from '@/lib/auth'

// Reads the session at request time, so it cannot prerender into the static
// shell. Everything behind this login is session-dependent, so blocking is
// the right trade rather than streaming an empty shell.
export const instant = false

import { Shell, type NavItem } from '@/components/shell'

const NAV: NavItem[] = [
  { href: '/portfolio', label: 'Portfolio' },
  { href: '/portfolio/compare', label: 'Compare' },
  { href: '/portfolio/bulk', label: 'Bulk upload' },
  { href: '/portfolio/review', label: 'Review' },
  { href: '/portfolio/reporting', label: 'Reporting' },
  { href: '/portfolio/help', label: 'Requests' },
  { href: '/portfolio/companies', label: 'Companies & access' },
]

export default async function WehLayout({ children }: LayoutProps<'/'>) {
  const user = await requireWeh()
  return (
    <Shell user={user} nav={NAV} navRoots={['/portfolio']} scopeLabel="Portfolio MIS">
      {children}
    </Shell>
  )
}
