import Dexie, { type EntityTable } from 'dexie'
import type { Account, Category, FxRate, Planned, Settings, Txn } from './lib/types'
import { DEFAULT_SETTINGS } from './lib/types'
import { DEMO_DB, buildDemo, isDemo } from './lib/demo'

interface Meta {
  key: string
  value: unknown
}

export class WalletDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  categories!: EntityTable<Category, 'id'>
  txns!: EntityTable<Txn, 'id'>
  planned!: EntityTable<Planned, 'id'>
  fx!: EntityTable<FxRate, 'currency'>
  meta!: EntityTable<Meta, 'key'>

  constructor() {
    // Sample data lives in its own database so real entries are never touched.
    super(isDemo() ? DEMO_DB : 'wallet')
    this.version(1).stores({
      accounts: 'id, updatedAt',
      categories: 'id, updatedAt',
      txns: 'id, date, accountId, toAccountId, categoryId, plannedId, updatedAt',
      planned: 'id, updatedAt',
      fx: 'currency',
      meta: 'key',
    })
  }
}

export const db = new WalletDB()

export function newId(): string {
  return crypto.randomUUID()
}

export function stamp<T extends object>(row: T): T & { id: string; createdAt: number; updatedAt: number } {
  const now = Date.now()
  return { id: newId(), createdAt: now, updatedAt: now, ...row }
}

export async function getSettings(): Promise<Settings> {
  const row = await db.meta.get('settings')
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) }
}

/** Settings that follow the user to other devices. PIN, lock and privacy toggles stay per device. */
export const SYNCED_SETTINGS = ['periodMode', 'bufferOverride', 'currencies', 'tipsEnabled', 'dismissedTips'] as const

export async function saveSettings(patch: Partial<Settings>, opts: { fromSync?: number } = {}): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const current = await getSettings()
    await db.meta.put({ key: 'settings', value: { ...current, ...patch } })
    const touchesSynced = SYNCED_SETTINGS.some((k) => k in patch)
    if (opts.fromSync) await db.meta.put({ key: 'settingsUpdatedAt', value: opts.fromSync })
    else if (touchesSynced) await db.meta.put({ key: 'settingsUpdatedAt', value: Date.now() })
  })
}

export const DEFAULT_CATEGORIES: { name: string; group: Category['group']; icon: string }[] = [
  { name: 'Food', group: 'need', icon: '' },
  { name: 'Transport', group: 'need', icon: '' },
  { name: 'Medical', group: 'need', icon: '' },
  { name: 'Emergency', group: 'need', icon: '' },
  { name: 'Bills', group: 'need', icon: '' },
  { name: 'School', group: 'need', icon: '' },
  { name: 'Load & internet', group: 'need', icon: '' },
  { name: 'Fun', group: 'want', icon: '' },
  { name: 'Shopping', group: 'want', icon: '' },
  { name: 'Eating out', group: 'want', icon: '' },
  { name: 'Savings', group: 'savings', icon: '' },
  { name: 'Allowance', group: 'income', icon: '' },
  { name: 'Salary', group: 'income', icon: '' },
  { name: 'Client pay', group: 'income', icon: '' },
  { name: 'Other income', group: 'income', icon: '' },
]

export async function seedCategories(): Promise<void> {
  // One transaction, so two calls at once (two tabs opening) can't both see an empty table and add every category twice.
  await db.transaction('rw', db.categories, async () => {
    if ((await db.categories.count()) > 0) return
    const now = Date.now()
    await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c, i) => ({ ...stamp(c), createdAt: now + i, updatedAt: now + i })))
  })
}

export async function wipeAll(): Promise<void> {
  await db.delete()
  await db.open()
}

/** Fills the sample-data database the first time it opens. */
export async function seedDemo(): Promise<void> {
  if (!isDemo() || (await db.accounts.count()) > 0) return
  const d = buildDemo(undefined, DEFAULT_CATEGORIES)
  await db.transaction('rw', [db.accounts, db.categories, db.txns, db.planned, db.meta, db.fx], async () => {
    await db.categories.clear()
    await db.categories.bulkAdd(d.categories)
    await db.accounts.bulkAdd(d.accounts)
    await db.txns.bulkAdd(d.txns)
    await db.planned.bulkAdd(d.planned)
    await db.fx.put({ currency: 'USD', rate: 58.2, date: d.txns[0]?.date ?? '', source: 'er-api' })
    await db.meta.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, onboarded: true, currencies: ['USD'] } })
  })
}
