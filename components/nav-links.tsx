'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

export type NavItem = { href: string; label: string }

export function NavLinks({ items, roots }: { items: NavItem[]; roots: string[] }) {
  const pathname = usePathname()

  return (
    <nav className="ml-auto flex items-center gap-0.5 overflow-x-auto">
      {items.map((item) => {
        // A portal root only highlights on an exact match, so /portfolio does not
        // stay lit while you are on /portfolio/review.
        const isRoot = roots.includes(item.href)
        const active = isRoot ? pathname === item.href : pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-md px-2.5 py-1.5 text-[13px] whitespace-nowrap transition-colors',
              active
                ? 'bg-accent-soft font-medium text-accent-strong'
                : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
