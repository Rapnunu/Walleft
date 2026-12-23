import { addDays, type Day } from './dates'
import type { Txn, TxnType } from './types'

/**
 * Entries worth offering again, most repeated first. The same note and category count as one,
 * with the amount and account used last. Planned bills are left out: the plan records those.
 */
export function recentEntries(txns: Txn[], type: TxnType, today: Day, max = 4): Txn[] {
  const from = addDays(today, -60)
  const groups = new Map<string, { last: Txn; count: number }>()
  for (const t of txns) {
    if (t.deleted || t.type !== type || t.adjustment || t.plannedId || !t.categoryId || t.date < from || t.date > today) continue
    const key = `${t.note?.trim().toLowerCase() ?? ''}|${t.categoryId}`
    const g = groups.get(key)
    if (!g) groups.set(key, { last: t, count: 1 })
    else {
      g.count++
      if (t.date > g.last.date || (t.date === g.last.date && t.createdAt > g.last.createdAt)) g.last = t
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || (a.last.date < b.last.date ? 1 : -1))
    .slice(0, max).map((g) => g.last)
}
