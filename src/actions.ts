import { db, stamp } from './db'
import { today } from './lib/dates'
import { withAdded } from './lib/envelopes'
import { findPlannedMatch, rescheduled, type Occurrence } from './lib/schedule'
import type { Account, Planned, Txn } from './lib/types'

/** Add an entry. Returns the planned item it was matched to, if any. */
export async function addTxn(t: Omit<Txn, 'id' | 'createdAt' | 'updatedAt'>): Promise<string | null> {
  return db.transaction('rw', db.txns, db.planned, async () => {
    const match = !t.plannedId && !t.adjustment ? findPlannedMatch(await db.planned.toArray(), t) : null
    if (match) {
      await db.planned.update(match.planned.id, { handled: [...match.planned.handled, match.date], updatedAt: Date.now() })
      await db.txns.add(stamp({ ...t, plannedId: match.planned.id, plannedDate: match.date }))
      return match.planned.name
    }
    await db.txns.add(stamp(t))
    return null
  })
}

export async function updateTxn(id: string, patch: Partial<Txn>): Promise<void> {
  await db.txns.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteTxn(t: Txn): Promise<void> {
  await db.transaction('rw', db.txns, db.planned, async () => {
    await db.txns.update(t.id, { deleted: true, updatedAt: Date.now() })
    // Deleting a recorded planned item puts it back on the plan.
    if (t.plannedId) {
      const p = await db.planned.get(t.plannedId)
      const day = t.plannedDate ?? t.date
      if (p) await db.planned.update(p.id, { handled: p.handled.filter((d) => d !== day), updatedAt: Date.now() })
    }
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
export async function markDone(o: Occurrence, amount: number, rate?: number): Promise<void> {
  const p = o.planned
  // Recorded on the day it is actually paid or received, early or late.
  const date = today()
  await db.transaction('rw', db.txns, db.planned, async () => {
    await db.txns.add(stamp({
      date, type: p.type, amount, currency: p.currency, accountId: p.accountId, categoryId: p.categoryId,
      note: p.name, plannedId: p.id, plannedDate: o.date, fxRateToPhp: rate,
    } as Omit<Txn, 'id' | 'createdAt' | 'updatedAt'>))
    const fresh = await db.planned.get(p.id)
    if (fresh) await db.planned.update(p.id, { handled: [...fresh.handled, o.date], updatedAt: Date.now() })
  })
}

export async function skip(o: Occurrence): Promise<void> {
  const fresh = await db.planned.get(o.planned.id)
  if (fresh) await db.planned.update(fresh.id, { handled: [...fresh.handled, o.date], updatedAt: Date.now() })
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
