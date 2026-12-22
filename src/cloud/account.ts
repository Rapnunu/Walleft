/**
 * Account and sync state for the UI. Keeps the device in step with the
 * person's account: sync on start, when back online, when the app comes to the
 * front, a few seconds after each change, and every couple of minutes.
 */
import Dexie from 'dexie'
import { db, getSettings, saveSettings, wipeAll } from '../db'
import { getSyncState, isApplyingRemote, linkDevice, pendingChanges, syncOnce, unlinkDevice, type LinkChoice } from './sync'
import * as neon from './neon'

export type AccountStatus = 'unavailable' | 'signed-out' | 'checking' | 'ask' | 'syncing' | 'synced' | 'offline' | 'error'
export interface AccountState { status: AccountStatus; email: string | null; lastSyncedAt: number | null; error: string | null }

let state: AccountState = { status: neon.cloudConfigured ? 'checking' : 'unavailable', email: null, lastSyncedAt: null, error: null }
const listeners = new Set<(s: AccountState) => void>()
const set = (patch: Partial<AccountState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l(state)) }
export const getAccountState = () => state
export function onAccountState(l: (s: AccountState) => void): () => void { listeners.add(l); return () => listeners.delete(l) }

let userId: string | null = null
let running: Promise<void> | null = null

async function finishLink() {
  // Signing in on a new device with an existing account skips the setup screens.
  const s = await getSettings()
  if (!s.onboarded && (await db.accounts.filter((a) => !a.deleted).count()) > 0) await saveSettings({ onboarded: true })
  const sync = await getSyncState()
  set({ status: 'synced', lastSyncedAt: sync?.lastSyncedAt ?? Date.now(), error: null })
  startAuto()
}

/** Sync now. Safe to call often: overlapping calls share one run. */
export function syncNow(): Promise<void> {
  if (!userId) return Promise.resolve()
  if (running) return running
  if (!navigator.onLine) { set({ status: 'offline' }); return Promise.resolve() }
  const uid = userId
  set({ status: 'syncing' })
  running = (async () => {
    try {
      await syncOnce(neon.remote(uid), uid)
      set({ status: 'synced', lastSyncedAt: Date.now(), error: null })
    } catch (e) {
      const msg = neon.friendlyError(e)
      // An expired session: ask to sign in again, keep the entries.
      if (/JWT|401|403|unauthor/i.test(String((e as Error)?.message ?? e))) {
        const u = await neon.currentUser().catch(() => null)
        if (!u) { userId = null; set({ status: 'signed-out', error: 'Your sign-in expired. Sign in again to keep syncing. Your entries are still here.' }); return }
      }
      set({ status: navigator.onLine ? 'error' : 'offline', error: navigator.onLine ? msg : null })
    } finally {
      running = null
    }
  })()
  return running
}

let autoStarted = false
function startAuto() {
  if (autoStarted) return
  autoStarted = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = (ms = 2500) => { clearTimeout(timer); timer = setTimeout(async () => { if (userId && !isApplyingRemote() && (await pendingChanges()) > 0) syncNow() }, ms) }
  Dexie.on('storagemutated', () => { if (!isApplyingRemote()) soon() })
  window.addEventListener('online', () => syncNow())
  window.addEventListener('offline', () => userId && set({ status: 'offline' }))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow() })
  setInterval(() => { if (document.visibilityState === 'visible') syncNow() }, 120_000)
}

/** Called once when the app opens. */
export async function initAccount(): Promise<void> {
  if (!neon.cloudConfigured) return
  const sync = await getSyncState()
  if (!sync) { set({ status: 'signed-out' }); return }
  set({ lastSyncedAt: sync.lastSyncedAt })
  if (!navigator.onLine) { userId = sync.userId; set({ status: 'offline' }); startAuto(); return }
  try {
    const u = await neon.currentUser()
    if (!u || u.id !== sync.userId) { set({ status: 'signed-out', error: u ? null : 'Your sign-in expired. Sign in again to keep syncing. Your entries are still here.' }); return }
    userId = u.id
    set({ email: u.email })
    startAuto()
    await syncNow()
  } catch {
    userId = sync.userId
    set({ status: 'offline' })
    startAuto()
  }
}

export type SignInResult = 'linked' | 'ask' | 'verify-email'

/** Sign in (or create an account), then link this device to it. */
export async function signIn(mode: 'sign-in' | 'sign-up', email: string, password: string): Promise<SignInResult> {
  const clean = email.trim().toLowerCase()
  if (mode === 'sign-up') await neon.signUp(clean, password)
  else await neon.signIn(clean, password)
  const u = await neon.currentUser()
  if (!u) return 'verify-email'
  const existing = await getSyncState()
  if (existing && existing.userId !== u.id) {
    await neon.signOut()
    throw new Error('This device is linked to a different account. Sign out of that account first.')
  }
  userId = u.id
  set({ email: u.email, status: 'syncing', error: null })
  const r = await linkDevice(neon.remote(u.id), u.id)
  if (r === 'ask') { set({ status: 'ask' }); return 'ask' }
  await finishLink()
  return 'linked'
}

/** The person chose what to do when both this device and the account have entries. */
export async function chooseLink(choice: LinkChoice): Promise<void> {
  if (!userId) throw new Error('Not signed in')
  set({ status: 'syncing' })
  await linkDevice(neon.remote(userId), userId, choice)
  await finishLink()
}

/** Save pending changes, then sign out and remove the data from this device. */
export async function signOut(everywhere = false): Promise<void> {
  if (userId && (await pendingChanges()) > 0) {
    if (!navigator.onLine) throw new Error('Some changes haven’t reached your account yet. Connect to the internet, then sign out.')
    await syncNow()
    if ((await pendingChanges()) > 0) throw new Error('Some changes haven’t reached your account yet. Try again in a moment.')
  }
  await neon.signOut(everywhere)
  await finishSignOut()
}

/** Cancel during the merge question: leave the account and keep this device as it was. */
export async function cancelLink(): Promise<void> {
  await neon.signOut().catch(() => {})
  userId = null
  set({ status: 'signed-out', email: null })
}

async function finishSignOut() {
  userId = null
  await wipeAll()
  for (const k of Object.keys(localStorage)) if (k.startsWith('wallet:')) localStorage.removeItem(k)
  location.reload()
}

/** Erase the account's data on the server and the account itself. Entries on this device stay. */
export async function deleteAccount(password: string): Promise<'deleted' | 'data-only'> {
  const r = await neon.deleteAccount(password)
  userId = null
  await unlinkDevice()
  set({ status: 'signed-out', email: null, lastSyncedAt: null })
  return r
}

/** "Erase everything" on this device: sign out quietly (the account keeps its entries), then wipe. */
export async function eraseDevice(): Promise<void> {
  if (neon.cloudConfigured && (await getSyncState())) await neon.signOut().catch(() => {})
  userId = null
  await wipeAll()
  localStorage.clear()
  location.reload()
}
