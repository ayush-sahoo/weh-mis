import { requireFounder } from '@/lib/auth'
import { Shell, type NavItem } from '@/components/shell'

const NAV: NavItem[] = [
  { href: '/company', label: 'Dashboard' },
  { href: '/company/submit', label: 'Submit MIS' },
  { href: '/company/history', label: 'History' },
  { href: '/company/help', label: 'Help from WEH' },
]

// Session-scoped throughout, so this segment blocks rather than prerendering.
export const instant = false

export default async function FounderLayout({ children }: LayoutProps<'/'>) {
  const user = await requireFounder()
  return (
    <Shell user={user} nav={NAV} navRoots={['/company']} scopeLabel="Founder portal">
      {children}
    </Shell>
  )
}
