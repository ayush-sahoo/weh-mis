'use client'

import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useFormStatus } from 'react-dom'
import {
  createCompany,
  inviteUser,
  revokeInvite,
  updateCompany,
  type AdminState,
} from '@/app/actions/admin'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { BUSINESS_MODEL_LABELS, cn, formatMonth } from '@/lib/utils'

const initial: AdminState = {}

const MODELS = ['d2c', 'saas', 'marketplace', 'lending', 'other'] as const
const STATUSES = ['active', 'exited', 'written_off'] as const

const field =
  'h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg ' +
  'placeholder:text-fg-subtle'
const label = 'mb-1 block text-[11px] font-medium text-fg-muted'

export type AdminOrg = {
  id: string
  name: string
  slug: string
  business_model: string
  sector: string | null
  fund: string | null
  status: string
  first_cheque_date: string | null
  members: { name: string; title: string | null }[]
}

export type AdminInvite = {
  id: string
  email: string
  role: string
  title: string | null
  orgName: string | null
  created_at: string
}

function Submit({ idle, busy }: { idle: string; busy: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="sm" disabled={pending}>
      {pending ? busy : idle}
    </Button>
  )
}

/**
 * Refresh the server data once an action succeeds. Doing this here rather than
 * with revalidatePath inside the action matters: revalidating the page a form
 * lives on remounts it and throws away the result the user still needs to read.
 */
function useRefreshOnSuccess(state: AdminState) {
  const router = useRouter()
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, state.notice, router])
}

function Message({ state }: { state: AdminState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">
        {state.error}
      </p>
    )
  }
  if (state.notice) {
    return (
      <p role="status" className="rounded-md bg-good-soft px-3 py-2 text-xs leading-snug text-good">
        {state.notice}
      </p>
    )
  }
  return null
}

export function CompanyAdmin({
  orgs,
  invites,
}: {
  orgs: AdminOrg[]
  invites: AdminInvite[]
}) {
  const [tab, setTab] = useState<'companies' | 'add' | 'invite'>('companies')

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-md border border-border bg-surface-2 p-0.5">
        {(
          [
            ['companies', `Companies (${orgs.length})`],
            ['add', 'Add a company'],
            ['invite', `Invite someone${invites.length ? ` (${invites.length} open)` : ''}`],
          ] as const
        ).map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={cn(
              'flex-1 rounded px-3 py-1.5 text-[13px] transition-colors',
              tab === key
                ? 'bg-surface font-medium text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg',
            )}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === 'companies' ? <CompanyList orgs={orgs} /> : null}
      {tab === 'add' ? <AddCompany /> : null}
      {tab === 'invite' ? <InvitePanel orgs={orgs} invites={invites} /> : null}
    </div>
  )
}

function AddCompany() {
  const [state, action] = useActionState(createCompany, initial)
  useRefreshOnSuccess(state)

  return (
    <Card>
      <CardHeader
        title="Add a portfolio company"
        subtitle="The URL slug is generated from the name. Business model decides which extra metrics are collected."
      />
      <CardBody>
        <form action={action} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="name">Company name</label>
              <input id="name" name="name" required placeholder="MasterChow" className={field} />
            </div>
            <div>
              <label className={label} htmlFor="business_model">Business model</label>
              <select id="business_model" name="business_model" defaultValue="d2c" className={field}>
                {MODELS.map((m) => (
                  <option key={m} value={m}>{BUSINESS_MODEL_LABELS[m]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="sector">Sector</label>
              <input id="sector" name="sector" placeholder="Food & Beverage" className={field} />
            </div>
            <div>
              <label className={label} htmlFor="fund">Fund</label>
              <input id="fund" name="fund" placeholder="Fund III" className={field} />
            </div>
            <div>
              <label className={label} htmlFor="first_cheque_date">First cheque</label>
              <input id="first_cheque_date" name="first_cheque_date" type="month" className={field} />
            </div>
            <div>
              <label className={label} htmlFor="website">Website</label>
              <input id="website" name="website" type="url" placeholder="https://" className={field} />
            </div>
          </div>
          <Submit idle="Add company" busy="Adding…" />
          <Message state={state} />
        </form>
      </CardBody>
    </Card>
  )
}

function CompanyList({ orgs }: { orgs: AdminOrg[] }) {
  const [state, action] = useActionState(updateCompany, initial)
  useRefreshOnSuccess(state)

  if (!orgs.length) {
    return (
      <Card>
        <CardBody className="py-10 text-center text-sm text-fg-muted">
          No companies yet. Add the first one.
        </CardBody>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      <Message state={state} />
      {orgs.map((o) => (
        <Card key={o.id}>
          <CardBody className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="text-sm font-semibold">{o.name}</h3>
              <span className="text-[11px] text-fg-subtle">/{o.slug}</span>
              {o.first_cheque_date ? (
                <span className="text-[11px] text-fg-subtle">
                  · first cheque {formatMonth(o.first_cheque_date)}
                </span>
              ) : null}
            </div>

            <form action={action} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="org_id" value={o.id} />
              <div className="min-w-[130px]">
                <label className={label}>Model</label>
                <select name="business_model" defaultValue={o.business_model} className={field}>
                  {MODELS.map((m) => (
                    <option key={m} value={m}>{BUSINESS_MODEL_LABELS[m]}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-[130px]">
                <label className={label}>Status</label>
                <select name="status" defaultValue={o.status} className={field}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{s.replace('_', ' ')}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-[150px] flex-1">
                <label className={label}>Sector</label>
                <input name="sector" defaultValue={o.sector ?? ''} className={field} />
              </div>
              <div className="min-w-[110px]">
                <label className={label}>Fund</label>
                <input name="fund" defaultValue={o.fund ?? ''} className={field} />
              </div>
              <Button type="submit" size="sm" variant="secondary">Save</Button>
            </form>

            <div className="border-t border-border pt-2">
              <p className="text-[11px] text-fg-subtle">
                {o.members.length
                  ? o.members
                      .map((m) => m.name + (m.title ? ` (${m.title})` : ''))
                      .join(', ')
                  : 'No founder linked yet — invite one from the Invite tab.'}
              </p>
            </div>
          </CardBody>
        </Card>
      ))}
    </div>
  )
}

function InvitePanel({ orgs, invites }: { orgs: AdminOrg[]; invites: AdminInvite[] }) {
  const [state, action] = useActionState(inviteUser, initial)
  const [revokeState, revokeAction] = useActionState(revokeInvite, initial)
  useRefreshOnSuccess(state)
  useRefreshOnSuccess(revokeState)
  const [role, setRole] = useState('founder')

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Invite someone"
          subtitle="No account is created here. They sign in at the login page with “Email me a sign-in link”, and the account is created and linked on first sign-in."
        />
        <CardBody>
          <form action={action} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="email">Email</label>
                <input id="email" name="email" type="email" required placeholder="founder@company.com" className={field} />
              </div>
              <div>
                <label className={label} htmlFor="role">Role</label>
                <select
                  id="role"
                  name="role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className={field}
                >
                  <option value="founder">Founder (one company)</option>
                  <option value="weh_member">WEH team</option>
                  <option value="weh_admin">WEH admin</option>
                </select>
              </div>
              {role === 'founder' ? (
                <>
                  <div>
                    <label className={label} htmlFor="org_id">Company</label>
                    <select id="org_id" name="org_id" required className={field}>
                      <option value="">Select…</option>
                      {orgs.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={label} htmlFor="title">Title</label>
                    <input id="title" name="title" placeholder="Founder" className={field} />
                  </div>
                </>
              ) : null}
            </div>
            <Submit idle="Record invite" busy="Saving…" />
            <Message state={state} />
            <p className="text-[11px] leading-snug text-fg-subtle">
              Sign-in emails go through Supabase. On the default setup that is rate
              limited to a few per hour, so configure custom SMTP before inviting a
              whole portfolio at once.
            </p>
          </form>
        </CardBody>
      </Card>

      {invites.length ? (
        <Card className="overflow-hidden">
          <CardHeader title="Open invites" subtitle="Not yet claimed" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Email</th>
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Role</th>
                  <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Company</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id} className="border-b border-border last:border-0">
                    <td className="px-3 py-2 text-xs">{i.email}</td>
                    <td className="px-3 py-2">
                      <Badge tone={i.role === 'founder' ? 'neutral' : 'accent'}>
                        {i.role.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-xs text-fg-muted">{i.orgName ?? '—'}</td>
                    <td className="px-3 py-2 text-right">
                      <form action={revokeAction}>
                        <input type="hidden" name="invite_id" value={i.id} />
                        <button
                          type="submit"
                          className="text-[11px] text-fg-subtle hover:text-bad"
                        >
                          Revoke
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CardBody className="pt-0">
            <Message state={revokeState} />
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}
