'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useTransition } from 'react'
import type { FounderOrg } from '@/lib/founder-org'

/**
 * Shown only to founders who actually have more than one company. For everyone
 * else it renders nothing rather than a one-option dropdown that looks broken.
 */
export function CompanyPicker({ orgs, current }: { orgs: FounderOrg[]; current: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  if (orgs.length < 2) return null

  return (
    <label className="flex items-center gap-2 text-xs text-fg-muted">
      <span>Company</span>
      <select
        value={current}
        disabled={pending}
        onChange={(e) => {
          const slug = e.target.value
          startTransition(() => {
            router.push(`${pathname}?org=${encodeURIComponent(slug)}`)
            router.refresh()
          })
        }}
        className="h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-fg disabled:opacity-60"
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.slug}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
}
