/**
 * Connection to the Walleft account service (Neon Auth + Neon Data API).
 * Loaded only when someone uses an account, so offline-only use stays light.
 */
import type { Remote, RemoteRow } from './sync'
import { isDemo } from '../lib/demo'

const AUTH_URL = import.meta.env.VITE_NEON_AUTH_URL as string
const DATA_API_URL = import.meta.env.VITE_NEON_DATA_API_URL as string

/** Accounts can be used on this build (the account service is configured). */
export const cloudConfigured = !!(AUTH_URL && DATA_API_URL) && !isDemo()

type Client = Awaited<ReturnType<typeof load>>
async function load() {
  const { createClient } = await import('@neon/neon-js')
  return createClient({ auth: { url: AUTH_URL }, dataApi: { url: DATA_API_URL } })
}
let clientPromise: Promise<Client> | null = null
export function client(): Promise<Client> {
  if (!cloudConfigured) return Promise.reject(new Error('Accounts are not available on this version of Walleft.'))
  return (clientPromise ??= load())
}

export interface CloudUser { id: string; email: string; name?: string; emailVerified: boolean }

/** Turns errors from the account service into plain sentences. */
export function friendlyError(e: unknown): string {
  const raw = (e as { message?: string; code?: string } | null)?.code ?? (e as Error | null)?.message ?? String(e)
  const text = String(raw)
  if (/EMAIL_NOT_VERIFIED|not verified/i.test(text)) return 'Please confirm your email first. Check your inbox for the link.'
  if (/INVALID_EMAIL_OR_PASSWORD|invalid email or password|invalid password|credential/i.test(text)) return 'That email and password don’t match.'
  if (/USER_ALREADY_EXISTS|already exists/i.test(text)) return 'An account with this email already exists. Try signing in.'
  if (/PASSWORD_TOO_SHORT|too short/i.test(text)) return 'Use a password with at least 8 characters.'
  if (/TOO_MANY|rate limit|429/i.test(text)) return 'Too many tries. Please wait a minute and try again.'
  if (/Failed to fetch|NetworkError|network/i.test(text)) return 'Can’t reach the account service. Check your internet and try again.'
  return 'Something went wrong. Please try again.'
}

type Result<T> = { data?: T | null; error?: { message?: string; code?: string; status?: number } | null }
function unwrap<T>(r: Result<T>): T {
  if (r?.error) throw r.error
  return r?.data as T
}

export async function currentUser(): Promise<CloudUser | null> {
  const c = await client()
  const r = (await c.auth.getSession()) as Result<{ user?: CloudUser | null }>
  if (r?.error) return null
  const u = r?.data?.user
  return u ? { id: u.id, email: u.email, name: u.name, emailVerified: !!u.emailVerified } : null
}

const callbackURL = () => `${location.origin}/?account=verified`

export async function signUp(email: string, password: string): Promise<void> {
  const c = await client()
  unwrap(await c.auth.signUp.email({ email, password, name: email.split('@')[0] || 'Walleft user', callbackURL: callbackURL() }) as Result<unknown>)
}

export async function signIn(email: string, password: string): Promise<void> {
  const c = await client()
  // No callbackURL here: with one, the sign-in reloads the page and interrupts linking this device.
  unwrap(await c.auth.signIn.email({ email, password }) as Result<unknown>)
}

export async function sendVerification(email: string): Promise<void> {
  const c = await client()
  unwrap(await c.auth.sendVerificationEmail({ email, callbackURL: callbackURL() }) as Result<unknown>)
}

export async function requestPasswordReset(email: string): Promise<void> {
  const c = await client()
  unwrap(await c.auth.requestPasswordReset({ email, redirectTo: `${location.origin}/?account=reset` }) as Result<unknown>)
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const c = await client()
  unwrap(await c.auth.resetPassword({ token, newPassword }) as Result<unknown>)
}

export async function signOut(everywhere = false): Promise<void> {
  const c = await client()
  if (everywhere) await c.auth.revokeSessions().catch(() => {})
  await c.auth.signOut().catch(() => {})
}

/** Erases every row of this user's data, then the login itself. */
export async function deleteAccount(password: string): Promise<'deleted' | 'data-only'> {
  const c = await client()
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  // Confirm it is really them before anything is erased.
  unwrap(await c.auth.signIn.email({ email: user.email, password }) as Result<unknown>)
  await remote(user.id).deleteAll()
  // Neon Auth only lets the server delete a login, so ask Walleft's server with this person's token.
  const s = (await c.auth.getSession()) as Result<{ session?: { token?: string } }>
  const token = s?.data?.session?.token
  let deleted = false
  if (token) {
    const r = await fetch('/api/delete-account', { method: 'POST', headers: { authorization: `Bearer ${token}` } }).catch(() => null)
    deleted = !!r?.ok
  }
  await c.auth.revokeSessions().catch(() => {})
  await c.auth.signOut().catch(() => {})
  return deleted ? 'deleted' : 'data-only'
}

const CHUNK = 200
const OVERLAP_MS = 10_000

/** The sync storage, through the Data API. The database only ever returns this user's rows. */
export function remote(userId: string): Remote {
  const table = async () => (await client()).from('records')
  return {
    async push(rows: RemoteRow[]) {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const batch = rows.slice(i, i + CHUNK).map((r) => ({ user_id: userId, kind: r.kind, id: r.id, data: r.data, updated_at: r.updated_at, deleted: r.deleted }))
        const { error } = await (await table()).upsert(batch, { onConflict: 'user_id,kind,id' })
        if (error) throw error
      }
    },
    async pull(since: string | null) {
      // Look a little further back than the last pull so a row saved at the same moment isn't missed.
      let cursor = since ? new Date(new Date(since).getTime() - OVERLAP_MS).toISOString() : null
      const out: RemoteRow[] = []
      for (let page = 0; page < 200; page++) {
        let q = (await table()).select('kind,id,data,updated_at,deleted,server_updated_at').order('server_updated_at', { ascending: true }).limit(1000)
        if (cursor) q = q.gt('server_updated_at', cursor)
        const { data, error } = await q
        if (error) throw error
        const rows = (data ?? []) as RemoteRow[]
        out.push(...rows.map((r) => ({ ...r, updated_at: Number(r.updated_at) })))
        if (rows.length < 1000) break
        cursor = rows[rows.length - 1].server_updated_at ?? cursor
      }
      return out
    },
    async hasAny() {
      const { data, error } = await (await table()).select('id').limit(1)
      if (error) throw error
      return (data ?? []).length > 0
    },
    async deleteAll() {
      const { error } = await (await table()).delete().eq('user_id', userId)
      if (error) throw error
    },
  }
}
