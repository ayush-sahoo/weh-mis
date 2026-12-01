'use server'

import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'

export type LoginState = { error?: string; notice?: string }

export async function signInWithPassword(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const next = String(formData.get('next') ?? '/')

  if (!email || !password) return { error: 'Enter your email and password.' }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    // Don't leak whether the address exists.
    return { error: 'Those details did not match an account.' }
  }
  redirect(next.startsWith('/') ? next : '/')
}

export async function sendMagicLink(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  if (!email) return { error: 'Enter your email address first.' }

  const hdrs = await headers()
  const origin =
    process.env.NEXT_PUBLIC_APP_URL ??
    `${hdrs.get('x-forwarded-proto') ?? 'http'}://${hdrs.get('host')}`

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  })

  if (error) return { error: 'Could not send the link. Try again in a moment.' }
  return { notice: `Check ${email} for a sign-in link.` }
}
