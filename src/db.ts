import Dexie, { type EntityTable } from 'dexie'
import type { Account, Category, FxRate, Planned, Settings, Txn } from './lib/types'
import { DEFAULT_SETTINGS } from './lib/types'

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
    super('wallet')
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
  if ((await db.categories.count()) > 0) return
  const now = Date.now()
  await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c, i) => ({ ...stamp(c), createdAt: now + i, updatedAt: now + i })))
}

export async function wipeAll(): Promise<void> {
  await db.delete()
  await db.open()
}
