// @vitest-environment node
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, getSettings, saveSettings, seedCategories, stamp } from '../db'
import { addTxn, deleteTxn, setAside } from '../actions'
import { getSyncState, linkDevice, pendingChanges, syncOnce, unlinkDevice, type Remote, type RemoteRow } from './sync'
import { today as now } from '../lib/dates'
import { exportJson, importJson } from '../lib/backup'
import { envelopeStatuses, everydayTxns } from '../lib/envelopes'
import type { Account } from '../lib/types'

/** A pretend server that behaves like the real table: per user, newest edit wins. */
class FakeServer {
  rows = new Map<string, RemoteRow & { user: string }>()
  clock = 0
  remote(user: string): Remote {
    return {
      push: async (rows) => {
        for (const r of rows) {
          const key = `${user}|${r.kind}|${r.id}`
          const old = this.rows.get(key)
          if (old && old.updated_at > r.updated_at) continue
          this.clock++
          this.rows.set(key, { ...structuredClone(r), user, server_updated_at: String(this.clock).padStart(10, '0') })
        }
      },
      pull: async (since) => [...this.rows.values()].filter((r) => r.user === user && (!since || r.server_updated_at! > since))
        .sort((a, b) => (a.server_updated_at! < b.server_updated_at! ? -1 : 1)).map(({ user: _u, ...r }) => structuredClone(r)),
      hasAny: async () => [...this.rows.values()].some((r) => r.user === user),
      deleteAll: async () => { for (const [k, r] of this.rows) if (r.user === user) this.rows.delete(k) },
    }
  }
}

async function freshDevice() {
  db.close()
  await db.delete()
  await db.open()
}
async function snapshot() {
  return { accounts: await db.accounts.toArray(), categories: await db.categories.toArray(), txns: await db.txns.toArray(), planned: await db.planned.toArray(), settings: await getSettings() }
}
async function restore(s: Awaited<ReturnType<typeof snapshot>>) {
  await freshDevice()
  await db.accounts.bulkPut(s.accounts); await db.categories.bulkPut(s.categories); await db.txns.bulkPut(s.txns); await db.planned.bulkPut(s.planned)
  await db.meta.put({ key: 'settings', value: s.settings })
}
const cash = () => stamp({ name: 'Cash', type: 'cash', currency: 'PHP', openingBalance: 300000 }) as Account
const today = '2026-12-22'

describe('sync', () => {
  let server: FakeServer
  beforeEach(async () => { server = new FakeServer(); await freshDevice() })

  it('brings existing entries into a new, empty account', async () => {
    await seedCategories()
    const a = cash(); await db.accounts.add(a)
    const food = (await db.categories.toArray()).find((c) => c.name === 'Food')!
    await addTxn({ date: today, type: 'expense', amount: 15000, currency: 'PHP', accountId: a.id, categoryId: food.id, note: 'Lunch' })
    await saveSettings({ periodMode: 'weekly' })
    expect(await linkDevice(server.remote('rap'), 'rap')).toBe('linked')
    const kinds = [...server.rows.values()].map((r) => r.kind)
    expect(kinds.filter((k) => k === 'accounts')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'txns')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'categories')).toHaveLength(15)
    expect(kinds).toContain('settings')
    expect(await pendingChanges()).toBe(0)
  })

  it('adds the default categories once, even when asked twice at the same moment', async () => {
    await Promise.all([seedCategories(), seedCategories()])
    expect(await db.categories.count()).toBe(15)
  })

  it('a second device signing in gets the same data, without duplicate categories', async () => {
    await seedCategories()
    const a = cash(); await db.accounts.add(a)
    await addTxn({ date: today, type: 'expense', amount: 15000, currency: 'PHP', accountId: a.id, note: 'Lunch' })
    await linkDevice(server.remote('rap'), 'rap')
    // Phone: a new install that seeded its own default categories.
    await freshDevice(); await seedCategories()
    expect(await linkDevice(server.remote('rap'), 'rap')).toBe('linked')
    expect(await db.categories.count()).toBe(15)
    expect((await db.txns.toArray()).map((t) => t.note)).toEqual(['Lunch'])
    expect(await db.accounts.count()).toBe(1)
  })

  it('edits and deletes travel between devices, newest edit wins', async () => {
    await seedCategories()
    const a = cash(); await db.accounts.add(a)
    await addTxn({ date: today, type: 'expense', amount: 10000, currency: 'PHP', accountId: a.id, note: 'Jeep' })
    await linkDevice(server.remote('rap'), 'rap')
    const laptop = await snapshot()
    const laptopSync = await getSyncState()
    // Phone signs in and deletes the entry.
    await freshDevice()
    await linkDevice(server.remote('rap'), 'rap')
    const t = (await db.txns.toArray())[0]
    await new Promise((r) => setTimeout(r, 5))
    await deleteTxn(t)
    await syncOnce(server.remote('rap'), 'rap')
    // Laptop syncs later and sees the delete.
    await restore(laptop); await db.meta.put({ key: 'sync', value: laptopSync })
    await syncOnce(server.remote('rap'), 'rap')
    expect((await db.txns.get(t.id))?.deleted).toBe(true)
  })

  it('asks when both the device and the account have entries, and merge keeps both', async () => {
    await seedCategories()
    const a = cash(); await db.accounts.add(a)
    const food = (await db.categories.toArray()).find((c) => c.name === 'Food')!
    await addTxn({ date: today, type: 'expense', amount: 10000, currency: 'PHP', accountId: a.id, categoryId: food.id, note: 'From laptop' })
    await linkDevice(server.remote('rap'), 'rap')
    // Another device used offline with its own entries.
    await freshDevice(); await seedCategories()
    const b = stamp({ name: 'GCash', type: 'ewallet', currency: 'PHP', openingBalance: 50000 }) as Account
    await db.accounts.add(b)
    const myFood = (await db.categories.toArray()).find((c) => c.name === 'Food')!
    await addTxn({ date: today, type: 'expense', amount: 5000, currency: 'PHP', accountId: b.id, categoryId: myFood.id, note: 'From phone' })
    expect(await linkDevice(server.remote('rap'), 'rap')).toBe('ask')
    expect(await linkDevice(server.remote('rap'), 'rap', 'merge')).toBe('linked')
    const txns = await db.txns.toArray()
    expect(txns.map((t) => t.note).sort()).toEqual(['From laptop', 'From phone'])
    expect(new Set(txns.map((t) => t.categoryId)).size).toBe(1) // both are the same Food category
    expect(await db.categories.count()).toBe(15)
    expect(await db.accounts.count()).toBe(2)
  })

  it('merge adds up what both devices put in the same envelope', async () => {
    const left = async () => {
      const [c, t, a] = [await db.categories.toArray(), await db.txns.toArray(), await db.accounts.toArray()]
      return envelopeStatuses(c, everydayTxns(t, a), {}, now()).map((e) => [e.category.name, e.left])
    }
    const setUp = async (put: number, spent: number) => {
      await seedCategories()
      const a = cash(); await db.accounts.add(a)
      const food = (await db.categories.toArray()).find((c) => c.name === 'Food')!
      if (put) await setAside([{ id: food.id, amount: put }])
      await addTxn({ date: now(), type: 'expense', amount: spent, currency: 'PHP', accountId: a.id, categoryId: food.id })
    }
    await setUp(100000, 10000)
    await linkDevice(server.remote('rap'), 'rap')
    await freshDevice(); await setUp(50000, 5000)
    await linkDevice(server.remote('rap'), 'rap', 'merge')
    expect(await left()).toEqual([['Food', 135000]])
    // A third device without envelopes: its spending is its own and doesn't drain the shared one.
    await freshDevice(); await setUp(0, 7000)
    await linkDevice(server.remote('rap'), 'rap', 'merge')
    expect(await left()).toEqual([['Food', 135000]])
    // A new device sees the same envelopes.
    await freshDevice(); await seedCategories()
    await linkDevice(server.remote('rap'), 'rap')
    expect(await left()).toEqual([['Food', 135000]])
  })

  it("replace uses only the account's data", async () => {
    await seedCategories(); await db.accounts.add(cash())
    await linkDevice(server.remote('rap'), 'rap')
    await freshDevice(); await seedCategories()
    await db.accounts.add(stamp({ name: 'Old phone wallet', type: 'cash', currency: 'PHP', openingBalance: 1 }) as Account)
    await linkDevice(server.remote('rap'), 'rap', 'replace')
    expect((await db.accounts.toArray()).map((x) => x.name)).toEqual(['Cash'])
  })

  it("never mixes two people's data", async () => {
    await seedCategories(); await db.accounts.add(cash())
    await linkDevice(server.remote('rap'), 'rap')
    await expect(linkDevice(server.remote('mia'), 'mia')).rejects.toThrow(/another account/)
    await expect(syncOnce(server.remote('mia'), 'mia')).rejects.toThrow()
    await unlinkDevice()
    expect(await getSyncState()).toBeNull()
    expect([...server.rows.values()].every((r) => r.user === 'rap')).toBe(true)
  })

  it('settings follow the account, but the PIN and hide-balances stay on the device', async () => {
    await seedCategories()
    await saveSettings({ currencies: ['USD'], hideBalances: true, lock: { salt: 's', hash: 'h', iterations: 1 } })
    await linkDevice(server.remote('rap'), 'rap')
    const pushed = [...server.rows.values()].find((r) => r.kind === 'settings')!
    expect(pushed.data).toEqual({ periodMode: 'income', bufferOverride: null, currencies: ['USD'], tipsEnabled: true, dismissedTips: {} })
    await freshDevice()
    await linkDevice(server.remote('rap'), 'rap')
    const s = await getSettings()
    expect(s.currencies).toEqual(['USD'])
    expect(s.lock).toBeNull()
    expect(s.hideBalances).toBe(false)
  })

  it('restoring a backup while signed in reaches the account and other devices', async () => {
    const pause = () => new Promise((r) => setTimeout(r, 5))
    const a = cash(); await db.accounts.add(a)
    const spend = (note: string) => addTxn({ date: today, type: 'expense', amount: 100, currency: 'PHP', accountId: a.id, note })
    const entries = async () => (await db.txns.toArray()).filter((t) => !t.deleted).map((t) => [t.note, t.amount])
    await spend('kept'); await saveSettings({ bufferOverride: 70000 })
    await linkDevice(server.remote('rap'), 'rap')
    const file = await (await exportJson()).text()
    await pause()
    await db.txns.toCollection().modify({ amount: 999, updatedAt: Date.now() })
    await spend('added later'); await saveSettings({ bufferOverride: 1 })
    await syncOnce(server.remote('rap'), 'rap')
    await pause()
    await importJson(file)
    await syncOnce(server.remote('rap'), 'rap')
    expect(await entries()).toEqual([['kept', 100]])
    expect((await getSettings()).bufferOverride).toBe(70000)
    await freshDevice()
    await linkDevice(server.remote('rap'), 'rap')
    expect(await entries()).toEqual([['kept', 100]])
    expect((await getSettings()).bufferOverride).toBe(70000)
  })

  it('restores a backup without an account, including older files that have no settings', async () => {
    const a = cash(); await db.accounts.add(a)
    const file = JSON.parse(await (await exportJson()).text())
    delete file.settings
    await freshDevice(); await saveSettings({ bufferOverride: 5 })
    await importJson(JSON.stringify(file))
    expect(await db.accounts.toArray()).toEqual([a])
    expect((await getSettings()).bufferOverride).toBe(5)
  })
})
