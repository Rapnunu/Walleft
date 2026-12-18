import { addDays, addMonths, daysInMonth, diffDays, parts, type Day } from './dates'
import type { Planned } from './types'

/** All occurrence dates of a planned item between `from` and `to`, inclusive. */
export function occurrences(p: Planned, from: Day, to: Day): Day[] {
  const out: Day[] = []
  const end = p.endDate && p.endDate < to ? p.endDate : to
  if (p.startDate > end) return out
  const push = (d: Day) => {
    if (d >= from && d <= end && d >= p.startDate) out.push(d)
  }
  const MAX = 1000
  switch (p.repeat) {
    case 'none':
      push(p.startDate)
      break
    case 'weekly':
    case 'biweekly': {
      const step = p.repeat === 'weekly' ? 7 : 14
      let d = p.startDate
      for (let i = 0; i < MAX && d <= end; i++, d = addDays(d, step)) push(d)
      break
    }
    case 'monthly': {
      const dom = parts(p.startDate)[2]
      for (let i = 0; i < MAX; i++) {
        const d = addMonths(p.startDate, i, dom)
        if (d > end) break
        push(d)
      }
      break
    }
    case 'semimonthly': {
      // The 15th and the 30th (or the last day of shorter months).
      const [sy, sm] = parts(p.startDate)
      for (let i = 0; i < MAX; i++) {
        const total = sy * 12 + (sm - 1) + i
        const y = Math.floor(total / 12)
        const m = (total % 12) + 1
        const first = `${y}-${String(m).padStart(2, '0')}-15`
        const last = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(30, daysInMonth(y, m))).padStart(2, '0')}`
        if (first > end) break
        push(first)
        push(last)
      }
      break
    }
  }
  return out
}

export interface Occurrence {
  planned: Planned
  date: Day
  /** True when the date is before today and it was never recorded. */
  overdue: boolean
}

/**
 * Upcoming occurrences from today to `to`, plus unrecorded ones from the last
 * `lookbackDays` days, which are treated as due today.
 */
export function upcoming(items: Planned[], today: Day, to: Day, lookbackDays = 14): Occurrence[] {
  const out: Occurrence[] = []
  const from = addDays(today, -lookbackDays)
  for (const p of items) {
    if (p.deleted) continue
    for (const d of occurrences(p, from, to)) {
      if (p.handled.includes(d)) continue
      out.push({ planned: p, date: d, overdue: d < today })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/**
 * When income or an expense is logged by hand, find the planned item it stands for:
 * same type, account and category, with an unrecorded occurrence within 3 days.
 * Linking it stops the plan from counting the same money twice.
 */
export function findPlannedMatch(
  items: Planned[],
  t: { type: string; accountId: string; categoryId?: string; date: Day },
  windowDays = 3,
): { planned: Planned; date: Day } | null {
  if ((t.type !== 'income' && t.type !== 'expense') || !t.categoryId) return null
  let best: { planned: Planned; date: Day; dist: number } | null = null
  for (const p of items) {
    if (p.deleted || p.type !== t.type || p.accountId !== t.accountId || p.categoryId !== t.categoryId) continue
    for (const d of occurrences(p, addDays(t.date, -windowDays), addDays(t.date, windowDays))) {
      if (p.handled.includes(d)) continue
      const dist = Math.abs(diffDays(d, t.date))
      if (!best || dist < best.dist) best = { planned: p, date: d, dist }
    }
  }
  return best && { planned: best.planned, date: best.date }
}
