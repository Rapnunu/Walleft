import { addDays, daysInMonth, diffDays, parts, weekday, type Day } from './dates'
import { txnBase, type Rates } from './forecast'
import type { Category, CategoryGroup, Txn } from './types'

export type PeriodKind = 'week' | 'month' | 'lastMonth' | '90d'

export interface Period {
  kind: PeriodKind
  from: Day
  to: Day
  /** Days of the period that have happened (for daily averages). */
  elapsed: number
  label: string
}

const pad = (n: number) => String(n).padStart(2, '0')

export function period(kind: PeriodKind, today: Day): Period {
  const [y, m] = parts(today)
  let from: Day, to: Day, label: string
  if (kind === 'week') {
    const wd = weekday(today)
    from = addDays(today, wd === 0 ? -6 : 1 - wd) // Monday
    to = addDays(from, 6)
    label = 'This week'
  } else if (kind === 'month') {
    from = `${y}-${pad(m)}-01`
    to = `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`
    label = 'This month'
  } else if (kind === 'lastMonth') {
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
    from = `${py}-${pad(pm)}-01`
    to = `${py}-${pad(pm)}-${pad(daysInMonth(py, pm))}`
    label = 'Last month'
  } else {
    from = addDays(today, -89)
    to = today
    label = 'Last 90 days'
  }
  const end = to < today ? to : today
  return { kind, from, to, elapsed: Math.max(1, diffDays(end, from) + 1), label }
}

/** The period of the same length right before. */
export function previous(p: Period): { from: Day; to: Day } {
  if (p.kind === 'month' || p.kind === 'lastMonth') {
    const [y, m] = parts(p.from)
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
    // Compare like with like: the same number of days into the previous month.
    const last = daysInMonth(py, pm)
    return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(Math.min(last, p.elapsed))}` }
  }
  const len = diffDays(p.to, p.from) + 1
  return { from: addDays(p.from, -len), to: addDays(p.from, -len + p.elapsed - 1) }
}

/** Real spending: expenses that are not balance corrections. */
export function isSpend(t: Txn): boolean {
  return !t.deleted && t.type === 'expense' && !t.adjustment
}

export interface Summary {
  spent: number
  received: number
  net: number
  dailyAverage: number
  byGroup: Record<Exclude<CategoryGroup, 'income'>, number>
  /** Moved from everyday accounts into savings accounts (not counted as spent). */
  saved: number
  byCategory: { category: Category | null; amount: number }[]
  buckets: { from: Day; to: Day; amount: number }[]
  bucketSize: 'day' | 'week'
  top: Txn[]
}

export function summarize(txns: Txn[], categories: Category[], rates: Rates, p: Period, today: Day, savingsAccounts: ReadonlySet<string> = new Set()): Summary {
  const inRange = txns.filter((t) => !t.deleted && t.date >= p.from && t.date <= p.to && t.date <= today)
  const spends = inRange.filter(isSpend)
  const catById = new Map(categories.map((c) => [c.id, c]))
  const byGroup = { need: 0, want: 0, savings: 0 }
  const byCat = new Map<string, number>()
  let spent = 0
  for (const t of spends) {
    const v = txnBase(t, rates)
    spent += v
    const c = t.categoryId ? catById.get(t.categoryId) : undefined
    const g = c && c.group !== 'income' ? c.group : 'need'
    byGroup[g] += v
    const key = c?.id ?? ''
    byCat.set(key, (byCat.get(key) ?? 0) + v)
  }
  // Transfers into a savings account count as saving, so Savings isn't stuck at zero.
  let saved = 0
  for (const t of inRange) {
    if (t.type === 'transfer' && t.toAccountId && savingsAccounts.has(t.toAccountId) && !savingsAccounts.has(t.accountId)) saved += txnBase(t, rates)
  }
  byGroup.savings += saved
  const received = inRange.filter((t) => t.type === 'income' && !t.adjustment).reduce((s, t) => s + txnBase(t, rates), 0)
  const byCategory = [...byCat].map(([id, amount]) => ({ category: catById.get(id) ?? null, amount })).sort((a, b) => b.amount - a.amount)

  const span = diffDays(p.to, p.from) + 1
  const bucketSize = span > 45 ? 'week' : 'day'
  const step = bucketSize === 'week' ? 7 : 1
  const buckets: Summary['buckets'] = []
  for (let d = p.from; d <= p.to; d = addDays(d, step)) {
    const end = addDays(d, step - 1) < p.to ? addDays(d, step - 1) : p.to
    buckets.push({ from: d, to: end, amount: 0 })
  }
  for (const t of spends) {
    const i = Math.floor(diffDays(t.date, p.from) / step)
    if (buckets[i]) buckets[i].amount += txnBase(t, rates)
  }
  const top = [...spends].sort((a, b) => txnBase(b, rates) - txnBase(a, rates)).slice(0, 5)
  return { spent, received, net: received - spent, dailyAverage: Math.round(spent / p.elapsed / 100) * 100, byGroup, saved, byCategory, buckets, bucketSize, top }
}

export interface BudgetStatus {
  category: Category
  budget: number
  spent: number
  /** Spent ÷ budget. */
  share: number
  /** Where this month ends at the current pace. */
  projected: number
  daysLeft: number
  state: 'ok' | 'warning' | 'over'
}

/** This month's spending against each category's monthly budget. */
export function budgets(txns: Txn[], categories: Category[], rates: Rates, today: Day): BudgetStatus[] {
  const p = period('month', today)
  const [, , d] = parts(today)
  const [y, m] = parts(today)
  const days = daysInMonth(y, m)
  const out: BudgetStatus[] = []
  for (const c of categories) {
    if (c.deleted || !c.monthlyBudget || c.monthlyBudget <= 0) continue
    const spent = txns.filter((t) => isSpend(t) && t.categoryId === c.id && t.date >= p.from && t.date <= today).reduce((s, t) => s + txnBase(t, rates), 0)
    const projected = Math.round((spent / d) * days)
    const share = spent / c.monthlyBudget
    // Pace is only a fair guess after the first week of the month.
    const state = spent > c.monthlyBudget ? 'over' : share >= 0.8 || (d >= 7 && projected > c.monthlyBudget) ? 'warning' : 'ok'
    out.push({ category: c, budget: c.monthlyBudget, spent, share, projected, daysLeft: days - d, state })
  }
  return out.sort((a, b) => b.share - a.share)
}
