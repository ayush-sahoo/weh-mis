'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { signInWithPassword, sendMagicLink, type LoginState } from '@/app/login/actions'
import { Button } from '@/components/ui/button'

const initial: LoginState = {}

function Submit({ idle, busy, variant = 'primary' as const }: {
  idle: string
  busy: string
  variant?: 'primary' | 'secondary'
}) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant={variant} disabled={pending} className="w-full">
      {pending ? busy : idle}
    </Button>
  )
}

const inputClass =
  'h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm ' +
  'text-fg placeholder:text-fg-subtle'

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState('')
  const [pwState, pwAction] = useActionState(signInWithPassword, initial)
  const [linkState, linkAction] = useActionState(sendMagicLink, initial)

  const error = pwState.error ?? linkState.error
  const notice = linkState.notice

  return (
    <div className="space-y-4">
      <form action={pwAction} className="space-y-3">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-fg-muted">
            Work email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-fg-muted">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            className={inputClass}
          />
        </div>
        <Submit idle="Sign in" busy="Signing in…" />
      </form>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-[11px] uppercase tracking-wide text-fg-subtle">or</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      {/* Reuses the email above, so founders without a password need no second field. */}
      <form action={linkAction}>
        <input type="hidden" name="email" value={email} />
        <Submit idle="Email me a sign-in link" busy="Sending…" variant="secondary" />
      </form>

      {error ? (
        <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-md bg-good-soft px-3 py-2 text-xs text-good">
          {notice}
        </p>
      ) : null}
    </div>
  )
}
