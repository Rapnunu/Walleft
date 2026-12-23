import { db, getSettings, saveSettings } from '../db'
import type { Settings } from './types'

const VERSION = 1

/** Settings worth keeping in a backup. The PIN and privacy choices belong to one device. */
type SavedSettings = Pick<Settings, 'periodMode' | 'bufferOverride' | 'currencies' | 'tipsEnabled'>

export async function exportJson(): Promise<Blob> {
  const { periodMode, bufferOverride, currencies, tipsEnabled } = await getSettings()
  const settings: SavedSettings = { periodMode, bufferOverride, currencies, tipsEnabled }
  const data = {
    app: 'wallet',
    version: VERSION,
    exportedAt: new Date().toISOString(),
    accounts: await db.accounts.toArray(),
    categories: await db.categories.toArray(),
    txns: await db.txns.toArray(),
    planned: await db.planned.toArray(),
    fx: await db.fx.toArray(),
    settings,
  }
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
}

function csvCell(v: unknown): string {
  let s = v === undefined || v === null ? '' : String(v)
  // Stop spreadsheet formula injection when the file is opened in Excel or Sheets.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export async function exportCsv(): Promise<Blob> {
  const [txns, accounts, categories] = await Promise.all([db.txns.toArray(), db.accounts.toArray(), db.categories.toArray()])
  const an = new Map(accounts.map((a) => [a.id, a.name]))
  const cn = new Map(categories.map((c) => [c.id, c.name]))
  const rows = [['date', 'type', 'amount', 'currency', 'account', 'to_account', 'category', 'note']]
  for (const t of txns.filter((t) => !t.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([t.date, t.type, (t.amount / 100).toFixed(2), t.currency, an.get(t.accountId) ?? '', t.toAccountId ? an.get(t.toAccountId) ?? '' : '', t.categoryId ? cn.get(t.categoryId) ?? '' : '', t.note ?? ''])
  }
  return new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' })
}

function isArr(v: unknown): v is Record<string, unknown>[] {
  return Array.isArray(v) && v.every((x) => x && typeof x === 'object')
}

/** Only settings with the right shape. Older backups have none. */
function readSettings(v: unknown): Partial<SavedSettings> {
  if (!v || typeof v !== 'object') return {}
  const s = v as Record<string, unknown>
  const out: Partial<SavedSettings> = {}
  if (s.periodMode === 'income' || s.periodMode === 'weekly') out.periodMode = s.periodMode
  if (s.bufferOverride === null || (typeof s.bufferOverride === 'number' && s.bufferOverride >= 0)) out.bufferOverride = s.bufferOverride
  if (Array.isArray(s.currencies) && s.currencies.every((c) => typeof c === 'string')) out.currencies = s.currencies
  if (typeof s.tipsEnabled === 'boolean') out.tipsEnabled = s.tipsEnabled
  return out
}

/**
 * Replace all data with a backup file. Validates the shape before touching anything.
 * When this device is linked to an account, the restored rows count as new edits and rows
 * that aren't in the backup are marked deleted, so sync carries the restore everywhere.
 */
export async function importJson(text: string): Promise<void> {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not a Walleft backup.')
  }
  // Backups keep the original 'wallet' id so files made before the Walleft rename still restore.
  if (data?.app !== 'wallet' || typeof data.version !== 'number' || data.version > VERSION) throw new Error('This file is not a Walleft backup.')
  const tables = ['accounts', 'categories', 'txns', 'planned', 'fx'] as const
  for (const t of tables) if (!isArr(data[t])) throw new Error(`Backup is missing ${t}.`)
  const ok = (rows: Record<string, unknown>[], key: string) => rows.every((r) => typeof r[key] === 'string')
  if (!ok(data.accounts as never, 'id') || !ok(data.txns as never, 'id') || !ok(data.planned as never, 'id') || !ok(data.categories as never, 'id')) {
    throw new Error('Backup file is damaged.')
  }
  await db.transaction('rw', [db.accounts, db.categories, db.txns, db.planned, db.fx, db.meta], async () => {
    const link = (await db.meta.get('sync'))?.value as { lastPushAt: number } | undefined
    const now = Math.max(Date.now(), (link?.lastPushAt ?? 0) + 1)
    for (const name of ['accounts', 'categories', 'txns', 'planned'] as const) {
      const table = db[name] as unknown as import('dexie').Table<Record<string, unknown>, string>
      const rows = data[name] as Record<string, unknown>[]
      const kept = new Set(rows.map((r) => r.id))
      const gone = link ? (await table.toArray()).filter((r) => !kept.has(r.id)) : []
      await table.clear()
      await table.bulkAdd(link ? [...rows.map((r) => ({ ...r, updatedAt: now })), ...gone.map((r) => ({ ...r, deleted: true, updatedAt: now }))] : rows)
    }
    await db.fx.clear()
    await db.fx.bulkAdd(data.fx as never)
  })
  const settings = readSettings(data.settings)
  if (Object.keys(settings).length) await saveSettings(settings)
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
