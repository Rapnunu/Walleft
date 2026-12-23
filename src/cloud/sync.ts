/**
 * Sync between this device and the user's account.
 *
 * The device stays the source of truth while offline. When online, it pushes rows
 * changed since the last sync and pulls rows changed elsewhere; the newest edit of
 * each row wins (the database enforces the same rule).
 */
import { today } from '../lib/dates'
import { envelopeStatuses, everydayTxns } from '../lib/envelopes'
import { db, getSettings, saveSettings, SYNCED_SETTINGS } from '../db'
import type { Account, Category, Settings, Txn } from '../lib/types'

export type Kind = 'accounts' | 'categories' | 'txns' | 'planned' | 'settings'
export const TABLE_KINDS = ['accounts', 'categories', 'txns', 'planned'] as const
type TableKind = (typeof TABLE_KINDS)[number]

export interface RemoteRow {
  kind: Kind
  id: string
  data: Record<string, unknown>
  updated_at: number
  deleted: boolean
  server_updated_at?: string
}

/** What sync needs from the server. The real one talks to the Neon Data API. */
export interface Remote {
  push(rows: RemoteRow[]): Promise<void>
  /** Rows changed after `since` (a server timestamp), oldest first. */
  pull(since: string | null): Promise<RemoteRow[]>
  hasAny(): Promise<boolean>
  deleteAll(): Promise<void>
}

export interface SyncState {
  userId: string
  /** Local time of the last successful push; rows edited after it get pushed. */
  lastPushAt: number
  /** Server time of the newest row pulled. */
  lastPullAt: string | null
  lastSyncedAt: number | null
}

export async function getSyncState(): Promise<SyncState | null> {
  return ((await db.meta.get('sync'))?.value as SyncState | undefined) ?? null
}
async function setSyncState(s: SyncState | null): Promise<void> {
  if (s) await db.meta.put({ key: 'sync', value: s })
  else await db.meta.delete('sync')
}

const table = (k: TableKind) => db[k] as unknown as import('dexie').Table<Record<string, unknown> & { id: string; updatedAt: number }, string>

/** Real entries on this device (default categories alone don't count). */
export async function hasLocalData(): Promise<boolean> {
  const [a, t, p] = await Promise.all([db.accounts.count(), db.txns.count(), db.planned.count()])
  return a + t + p > 0
}

async function collectChanges(since: number): Promise<RemoteRow[]> {
  const rows: RemoteRow[] = []
  for (const kind of TABLE_KINDS) {
    const changed = await table(kind).where('updatedAt').above(since).toArray()
    for (const r of changed) rows.push({ kind, id: r.id, data: r, updated_at: r.updatedAt, deleted: !!r.deleted })
  }
  const settingsAt = ((await db.meta.get('settingsUpdatedAt'))?.value as number | undefined) ?? 0
  if (settingsAt > since) {
    const s = await getSettings()
    const data: Record<string, unknown> = {}
    for (const k of SYNCED_SETTINGS) data[k] = s[k]
    rows.push({ kind: 'settings', id: 'settings', data, updated_at: settingsAt, deleted: false })
  }
  return rows
}

let applying = false
/** True while pulled rows are being written, so local-change watchers can ignore them. */
export const isApplyingRemote = () => applying

async function applyRemote(rows: RemoteRow[]): Promise<number> {
  let changed = 0
  applying = true
  try {
    for (const r of rows) {
      if (r.kind === 'settings') {
        const localAt = ((await db.meta.get('settingsUpdatedAt'))?.value as number | undefined) ?? 0
        if (r.updated_at > localAt) {
          const patch: Partial<Settings> = {}
          for (const k of SYNCED_SETTINGS) if (k in r.data) (patch as Record<string, unknown>)[k] = r.data[k]
          await saveSettings(patch, { fromSync: r.updated_at })
          changed++
        }
        continue
      }
      if (!(TABLE_KINDS as readonly string[]).includes(r.kind)) continue
      const t = table(r.kind as TableKind)
      const local = await t.get(r.id)
      if (!local || local.updatedAt < r.updated_at) {
        await t.put({ ...r.data, id: r.id, updatedAt: r.updated_at, deleted: r.deleted || undefined } as never)
        changed++
      }
    }
  } finally {
    applying = false
  }
  return changed
}

const newest = (rows: RemoteRow[], fallback: string | null) =>
  rows.reduce<string | null>((m, r) => (r.server_updated_at && (!m || r.server_updated_at > m) ? r.server_updated_at : m), fallback)

/** One round: push local edits, then pull edits made on other devices. */
export async function syncOnce(remote: Remote, userId: string): Promise<{ pushed: number; pulled: number }> {
  const state = await getSyncState()
  if (!state || state.userId !== userId) throw new Error('This device is not linked to this account.')
  const startedAt = Date.now()
  const out = await collectChanges(state.lastPushAt)
  if (out.length) await remote.push(out)
  const incoming = await remote.pull(state.lastPullAt)
  const pulled = await applyRemote(incoming)
  // Rows can carry timestamps a few ms ahead (default categories are spaced by 1 ms).
  const lastPushAt = out.reduce((m, r) => Math.max(m, r.updated_at), startedAt)
  await setSyncState({ userId, lastPushAt, lastPullAt: newest(incoming, state.lastPullAt), lastSyncedAt: Date.now() })
  return { pushed: out.length, pulled }
}

const rates = async () => Object.fromEntries((await db.fx.toArray()).map((r) => [r.currency, r.rate]))

function envelopesLeft(categories: Category[], txns: Txn[], accounts: Account[], fx: Record<string, number>): Map<string, number> {
  return new Map(envelopeStatuses(categories, everydayTxns(txns, accounts), fx, today()).map((e) => [e.category.id, e.left]))
}

export type LinkChoice = 'merge' | 'replace'

/**
 * First sign-in on this device. Returns 'ask' when both this device and the
 * account already have entries, so the person can choose what to keep.
 */
export async function linkDevice(remote: Remote, userId: string, choice?: LinkChoice): Promise<'linked' | 'ask'> {
  const existing = await getSyncState()
  if (existing && existing.userId !== userId) throw new Error('This device holds another account’s data. Sign out of it first.')
  if (existing) return 'linked'
  const [remoteHas, localHas] = await Promise.all([remote.hasAny(), hasLocalData()])
  if (remoteHas && localHas && !choice) return 'ask'

  if (remoteHas && (!localHas || choice === 'replace')) {
    // Use the account's data: clear this device's entries, then pull everything.
    await db.transaction('rw', [db.accounts, db.categories, db.txns, db.planned], async () => {
      await Promise.all([db.accounts.clear(), db.categories.clear(), db.txns.clear(), db.planned.clear()])
    })
    await setSyncState({ userId, lastPushAt: Date.now(), lastPullAt: null, lastSyncedAt: null })
    await syncOnce(remote, userId)
    return 'linked'
  }

  if (remoteHas && choice === 'merge') {
    // Keep both. Categories with the same name become one, so totals don't split.
    const all = await remote.pull(null)
    const remoteCats = all.filter((r) => r.kind === 'categories' && !r.deleted)
    const remoteOpen = new Set(remoteCats.filter((r) => r.data.envelope).map((r) => r.id))
    const byName = new Map(remoteCats.map((r) => [String(r.data.name ?? '').trim().toLowerCase(), r.id]))
    const localCats = await db.categories.toArray()
    // Both sides may have put money in the same envelope. Both sides' accounts are kept,
    // so what is left in each envelope is added up too.
    const left = new Map<string, number>()
    const here = envelopesLeft(localCats, await db.txns.toArray(), await db.accounts.toArray(), await rates())
    const live = <T,>(kind: Kind) => all.filter((r) => r.kind === kind && !r.deleted).map((r) => ({ ...r.data, id: r.id }) as T)
    const there = envelopesLeft(live<Category>('categories'), live<Txn>('txns'), live<Account>('accounts'), await rates())
    for (const c of localCats) {
      const target = byName.get(c.name.trim().toLowerCase())
      if (!target || target === c.id) continue
      if (c.envelope || remoteOpen.has(target)) left.set(target, (left.get(target) ?? 0) + (here.get(c.id) ?? 0))
      await db.transaction('rw', [db.txns, db.planned, db.categories], async () => {
        const now = Date.now()
        await db.txns.where('categoryId').equals(c.id).modify({ categoryId: target, updatedAt: now })
        await db.planned.filter((p) => p.categoryId === c.id).modify({ categoryId: target, updatedAt: now })
        await db.categories.delete(c.id)
      })
    }
    await applyRemote(all)
    for (const [id, amount] of left) {
      const day = today(), now = Date.now()
      // Reopened now with the combined amount; earlier spending is already taken off.
      await db.categories.update(id, { envelope: { openedAt: now, openedOn: day, added: { [day.slice(0, 7)]: amount + (there.get(id) ?? 0) } }, updatedAt: now })
    }
    await setSyncState({ userId, lastPushAt: 0, lastPullAt: newest(all, null), lastSyncedAt: null })
    await syncOnce(remote, userId)
    return 'linked'
  }

  // Empty account: bring everything on this device into it.
  await setSyncState({ userId, lastPushAt: 0, lastPullAt: null, lastSyncedAt: null })
  await db.meta.put({ key: 'settingsUpdatedAt', value: Date.now() })
  await syncOnce(remote, userId)
  return 'linked'
}

/** Forget the link (used on sign-out and account deletion). */
export async function unlinkDevice(): Promise<void> {
  await setSyncState(null)
}

/** Rows not yet sent to the account. */
export async function pendingChanges(): Promise<number> {
  const s = await getSyncState()
  if (!s) return 0
  return (await collectChanges(s.lastPushAt)).length
}
