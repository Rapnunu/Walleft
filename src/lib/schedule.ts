import { addDays, addMonths, daysInMonth, diffDays, parts, today as dayOf, type Day } from './dates'
import type { Planned, Repeat } from './types'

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

/** How long an unrecorded item stays on the plan. A one-off stays for a year; repeating ones about two rounds or a month. */
const OVERDUE_DAYS: Record<Repeat, number> = { none: 365, monthly: 62, semimonthly: 31, biweekly: 31, weekly: 31 }

/** Dates this long before a plan was made are history, not something still owed. */
const BEFORE_CREATED_DAYS = 14

/**
 * Upcoming occurrences from today to `to`, plus older ones that were never recorded.
 * `lookbackDays` overrides how far back to look.
 */
export function upcoming(items: Planned[], today: Day, to: Day, lookbackDays?: number): Occurrence[] {
  const out: Occurrence[] = []
  for (const p of items) {
    if (p.deleted) continue
    const back = addDays(today, -(lookbackDays ?? OVERDUE_DAYS[p.repeat]))
    const known = addDays(dayOf(new Date(p.createdAt)), -BEFORE_CREATED_DAYS)
    const from = known > back && known < today ? known : back
    for (const d of occurrences(p, from, to)) {
      if (p.handled.includes(d)) continue
      out.push({ planned: p, date: d, overdue: d < today })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/** Bills like electricity change a little each time, so a match may differ by a quarter. */
const SIMILAR_AMOUNT = 0.25

/**
 * When income or an expense is logged by hand, find the planned item it stands for:
 * same type, account and category, a similar amount, and an unrecorded occurrence within
 * 3 days. Without the amount, a ₱50 fee would mark a ₱5,000 rent as paid.
 * Linking it stops the plan from counting the same money twice.
 */
export function findPlannedMatch(
  items: Planned[],
  t: { type: string; amount: number; accountId: string; categoryId?: string; date: Day },
  windowDays = 3,
): { planned: Planned; date: Day } | null {
  if ((t.type !== 'income' && t.type !== 'expense') || !t.categoryId) return null
  let best: { planned: Planned; date: Day; dist: number } | null = null
  for (const p of items) {
    if (p.deleted || p.type !== t.type || p.accountId !== t.accountId || p.categoryId !== t.categoryId) continue
    if (Math.abs(t.amount - p.amount) > p.amount * SIMILAR_AMOUNT) continue
    for (const d of occurrences(p, addDays(t.date, -windowDays), addDays(t.date, windowDays))) {
      if (p.handled.includes(d)) continue
      const dist = Math.abs(diffDays(d, t.date))
      if (!best || dist < best.dist) best = { planned: p, date: d, dist }
    }
  }
  return best && { planned: best.planned, date: best.date }
}

const STEP_DAYS: Record<Repeat, number> = { none: 0, weekly: 7, biweekly: 14, semimonthly: 15, monthly: 30 }

/**
 * Handled dates after a plan's dates are changed. Without this, moving a weekly bill by a
 * day would bring back every week that was already paid.
 *  - A new date close to one already handled counts as handled too.
 *  - Of the other past dates, only as many stay open as were open before.
 */
export function rescheduled(before: Planned, after: Pick<Planned, 'startDate' | 'repeat' | 'endDate'>, today: Day): Day[] {
  if (before.startDate === after.startDate && before.repeat === after.repeat) return before.handled
  const reach = Math.floor(Math.min(STEP_DAYS[before.repeat], STEP_DAYS[after.repeat]) / 2)
  const dates = occurrences({ ...before, ...after }, after.startDate, addDays(today, 62))
  const handled = new Set(before.handled)
  for (const d of dates) if (reach > 0 && before.handled.some((h) => Math.abs(diffDays(d, h)) <= reach)) handled.add(d)
  const open = upcoming([before], today, today).filter((o) => o.overdue).length
  const past = dates.filter((d) => d < today && !handled.has(d))
  for (const d of past.slice(0, Math.max(0, past.length - open))) handled.add(d)
  return [...handled].sort()
}
