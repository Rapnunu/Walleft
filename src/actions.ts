import { db, stamp } from './db'
import { today } from './lib/dates'
import { withAdded } from './lib/envelopes'
import { findPlannedMatch, rescheduled, type Occurrence, type PlanLink } from './lib/schedule'
import type { Account, Planned, Txn } from './lib/types'

type NewTxn = Omit<Txn, 'id' | 'createdAt' | 'updatedAt'>
type Undo = () => Promise<void>

/** What an entry was recorded for. With `keepRest`, a smaller amount leaves the difference on the plan. */
export type Link = PlanLink & { keepRest?: boolean }

export interface Added {
  /** The planned item it was recorded for, if any. */
  matched: string | null
  undo: Undo
}

/** Later than the row's last edit, so sync always sees the newer one. */
const after = (row: { updatedAt: number }) => Math.max(Date.now(), row.updatedAt + 1)

/** Add an entry. Without `link` it looks for a planned item it stands for; `null` means it is for none. */
export async function addTxn(t: NewTxn, link?: Link | null): Promise<Added> {
  return db.transaction('rw', db.txns, db.planned, async () => {
    const plans = await db.planned.toArray()
    const l: Link | null = link !== undefined ? link : !t.plannedId && !t.adjustment ? findPlannedMatch(plans, t) : null
    const p = l && plans.find((x) => x.id === l.planned.id)
    const row = stamp(l && p ? { ...t, plannedId: p.id, plannedDate: l.date } : t) as Txn
    await db.txns.add(row)
    if (l && p) {
      await db.planned.update(p.id, { handled: [...p.handled, l.date], updatedAt: after(p) })
      const rest = p.amount - t.amount
      if (l.keepRest && rest > 0) {
        await db.planned.add(stamp({
          name: `${p.name.replace(/ \(rest\)$/, '')} (rest)`, type: p.type, amount: rest, currency: p.currency, accountId: p.accountId, categoryId: p.categoryId,
          // Nobody knows when the rest of an income comes. Due today means it isn't counted until received.
          startDate: p.type === 'income' || l.date < today() ? today() : l.date, repeat: 'none', certainty: p.certainty, handled: [], restOf: row.id,
        }) as Planned)
      }
    }
    return { matched: p?.name ?? null, undo: async () => { await deleteTxn(row) } }
  })
}

/** What is still planned after a part payment, if it hasn't been recorded or removed since. */
async function restOf(id: string): Promise<Planned | undefined> {
  return db.planned.filter((p) => p.restOf === id && !p.deleted && p.handled.length === 0).first()
}

/**
 * Change an entry. Moving it to another type or category means it wasn't for its planned
 * item after all, so that item goes back on the plan; its name is returned as `unlinked`.
 */
export async function updateTxn(id: string, patch: Partial<Txn>): Promise<{ unlinked: string | null }> {
  return db.transaction('rw', db.txns, db.planned, async () => {
    const before = await db.txns.get(id)
    if (!before) return { unlinked: null }
    const rest = await restOf(id)
    const p = before.plannedId ? await db.planned.get(before.plannedId) : undefined
    const now = { ...before, ...patch }
    if (p && !p.deleted && (now.type !== p.type || (before.categoryId && now.categoryId !== before.categoryId && now.categoryId !== p.categoryId))) {
      await db.txns.update(id, { ...patch, plannedId: undefined, plannedDate: undefined, updatedAt: after(before) })
      await db.planned.update(p.id, { handled: p.handled.filter((d) => d !== (before.plannedDate ?? before.date)), updatedAt: after(p) })
      if (rest) await db.planned.update(rest.id, { deleted: true, updatedAt: after(rest) })
      return { unlinked: p.name }
    }
    await db.txns.update(id, { ...patch, updatedAt: after(before) })
    if (rest && patch.amount !== undefined) {
      const amount = rest.amount + before.amount - patch.amount
      await db.planned.update(rest.id, amount > 0 ? { amount, updatedAt: after(rest) } : { deleted: true, updatedAt: after(rest) })
    }
    return { unlinked: null }
  })
}

/** Delete an entry. Returns a way to bring it back. */
export async function deleteTxn(t: Txn): Promise<Undo> {
  return db.transaction('rw', db.txns, db.planned, async () => {
    const row = await db.txns.get(t.id)
    if (!row || row.deleted) return async () => {}
    const rest = await restOf(t.id)
    const p = row.plannedId ? await db.planned.get(row.plannedId) : undefined
    const day = row.plannedDate ?? row.date
    await db.txns.update(row.id, { deleted: true, updatedAt: after(row) })
    // Deleting a recorded planned item puts it back on the plan, in full.
    if (p) await db.planned.update(p.id, { handled: p.handled.filter((d) => d !== day), updatedAt: after(p) })
    if (rest) await db.planned.update(rest.id, { deleted: true, updatedAt: after(rest) })
    return () => db.transaction('rw', db.txns, db.planned, async () => {
      const gone = await db.txns.get(row.id)
      if (!gone?.deleted) return
      await db.txns.update(row.id, { deleted: undefined, updatedAt: after(gone) })
      const plan = p && (await db.planned.get(p.id))
      if (plan && !plan.handled.includes(day)) await db.planned.update(plan.id, { handled: [...plan.handled, day], updatedAt: after(plan) })
      const left = rest && (await db.planned.get(rest.id))
      if (left) await db.planned.update(left.id, { deleted: undefined, updatedAt: after(left) })
    })
  })
}

export async function savePlanned(p: Omit<Planned, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<void> {
  if (p.id) {
    const id = p.id
    await db.transaction('rw', db.planned, async () => {
      const before = await db.planned.get(id)
      await db.planned.update(id, { ...p, handled: before ? rescheduled(before, p, today()) : p.handled, updatedAt: Date.now() })
    })
  } else {
    const { id: _omit, ...rest } = p
    void _omit
    await db.planned.add(stamp(rest) as Planned)
  }
}

export async function deletePlanned(id: string): Promise<void> {
  await db.planned.update(id, { deleted: true, updatedAt: Date.now() })
}

/** Record a planned occurrence as a real transaction (amount can differ from the plan). */
export async function markDone(o: Occurrence, amount: number, opts: { rate?: number; keepRest?: boolean } = {}): Promise<Added> {
  const p = o.planned
  // Recorded on the day it is actually paid or received, early or late.
  return addTxn({
    date: today(), type: p.type, amount, currency: p.currency, accountId: p.accountId, categoryId: p.categoryId, note: p.name, fxRateToPhp: opts.rate,
  }, { planned: p, date: o.date, keepRest: opts.keepRest })
}

/** Leave one occurrence out. Returns a way to bring it back. */
export async function skip(o: Occurrence): Promise<Undo> {
  const set = (change: (handled: string[]) => string[]) => db.transaction('rw', db.planned, async () => {
    const fresh = await db.planned.get(o.planned.id)
    if (fresh) await db.planned.update(fresh.id, { handled: change(fresh.handled), updatedAt: after(fresh) })
  })
  await set((h) => [...h, o.date])
  return () => set((h) => h.filter((d) => d !== o.date))
}

/** Move money between envelopes. `null` stands for money that isn't set aside. */
export async function moveMoney(from: string | null, to: string | null, amount: number): Promise<void> {
  if (amount <= 0 || from === to) return
  await setAside([...(from ? [{ id: from, amount: -amount }] : []), ...(to ? [{ id: to, amount }] : [])])
}

/** Put money in several envelopes at once, opening the ones that don't exist yet. */
export async function setAside(changes: { id: string; amount: number }[]): Promise<void> {
  const day = today()
  await db.transaction('rw', db.categories, async () => {
    for (const { id, amount } of changes) {
      const c = await db.categories.get(id)
      if (c && amount !== 0) await db.categories.update(id, { envelope: withAdded(c, amount, day), updatedAt: Date.now() })
    }
  })
}

/** Close an envelope. Whatever is left in it becomes free money again. */
export async function closeEnvelope(id: string): Promise<void> {
  await db.categories.update(id, { envelope: undefined, updatedAt: Date.now() })
}

/** Move pesos into a savings account, creating one when there is none yet. */
export async function moveToSavings(amount: number, fromId: string, savingsId: string | null): Promise<void> {
  await db.transaction('rw', db.accounts, db.txns, db.planned, async () => {
    let to = savingsId
    if (!to) {
      const account = stamp({ name: 'Savings', type: 'savings', currency: 'PHP', openingBalance: 0 }) as Account
      await db.accounts.add(account)
      to = account.id
    }
    await addTxn({ date: today(), type: 'transfer', amount, currency: 'PHP', accountId: fromId, toAccountId: to, note: 'Savings' })
  })
}
