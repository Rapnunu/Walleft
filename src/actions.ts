import { db, stamp } from './db'
import { today } from './lib/dates'
import type { Occurrence } from './lib/schedule'
import type { Planned, Txn } from './lib/types'

export async function addTxn(t: Omit<Txn, 'id' | 'createdAt' | 'updatedAt'>): Promise<void> {
  await db.txns.add(stamp(t))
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
  if (p.id) await db.planned.update(p.id, { ...p, updatedAt: Date.now() })
  else {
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
  const date = o.overdue ? today() : o.date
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
