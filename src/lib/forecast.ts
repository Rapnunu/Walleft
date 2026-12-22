import { addDays, diffDays, weekday, type Day } from './dates'
import { toBase } from './money'
import { upcoming, type Occurrence } from './schedule'
import type { Account, Category, Planned, Settings, Txn } from './types'

export type Rates = Record<string, number>

export const DEFAULT_BUFFER = 50000 // ₱500 in centavos

export function rateOf(rates: Rates, currency: string): number | undefined {
  return currency === 'PHP' ? 1 : rates[currency]
}

/**
 * Balance of each account in its own currency (minor units). Income and expenses dated
 * after `asOf` are left out; the forecast picks them up on their date instead.
 */
export function accountBalances(accounts: Account[], txns: Txn[], asOf?: Day): Record<string, number> {
  const bal: Record<string, number> = {}
  for (const a of accounts) if (!a.deleted) bal[a.id] = a.openingBalance
  for (const t of txns) {
    if (t.deleted) continue
    if (asOf && t.type !== 'transfer' && t.date > asOf) continue
    if (t.type === 'income') bal[t.accountId] = (bal[t.accountId] ?? 0) + t.amount
    else if (t.type === 'expense') bal[t.accountId] = (bal[t.accountId] ?? 0) - t.amount
    else if (t.type === 'transfer') {
      bal[t.accountId] = (bal[t.accountId] ?? 0) - t.amount
      if (t.toAccountId) bal[t.toAccountId] = (bal[t.toAccountId] ?? 0) + (t.toAmount ?? t.amount)
    }
  }
  return bal
}

export function totalInBase(accounts: Account[], balances: Record<string, number>, rates: Rates): number {
  let sum = 0
  for (const a of accounts) {
    if (a.deleted || a.archived) continue
    sum += toBase(balances[a.id] ?? 0, a.currency, rateOf(rates, a.currency))
  }
  return sum
}

/** PHP value of a transaction, using the rate saved with it when there is one. */
export function txnBase(t: Txn, rates: Rates): number {
  return toBase(t.amount, t.currency, t.fxRateToPhp ?? rateOf(rates, t.currency))
}

/**
 * Buffer: 7 days of average spending on needs over the last 30 days.
 * Falls back to ₱500 until there are 14 days of history.
 */
export function autoBuffer(txns: Txn[], categories: Category[], rates: Rates, today: Day): number {
  const live = txns.filter((t) => !t.deleted)
  if (live.length === 0) return DEFAULT_BUFFER
  const first = live.reduce((min, t) => (t.date < min ? t.date : min), today)
  if (diffDays(today, first) < 14) return DEFAULT_BUFFER
  const needs = new Set(categories.filter((c) => c.group === 'need').map((c) => c.id))
  const from = addDays(today, -30)
  let spent = 0
  for (const t of live) {
    if (t.type === 'expense' && t.date > from && t.date <= today && t.categoryId && needs.has(t.categoryId)) {
      spent += txnBase(t, rates)
    }
  }
  // Whole pesos: a buffer of ₱1,791 reads better than ₱1,791.77.
  return Math.round((spent / 30) * 7 / 100) * 100
}

export interface ForecastDay {
  date: Day
  /** Projected total at the end of the day (cautious: sure + likely income). */
  balance: number
  /** Projected total counting "maybe" income too. */
  hopeful: number
  items: Occurrence[]
}

export interface Forecast {
  now: number
  days: ForecastDay[]
}

function occBase(o: Occurrence, rates: Rates): number {
  const v = toBase(o.planned.amount, o.planned.currency, rateOf(rates, o.planned.currency))
  return o.planned.type === 'income' ? v : -v
}

/** Future-dated income and expenses, shaped like one-off planned items for the forecast. */
export function futureAsPlanned(txns: Txn[], today: Day): Planned[] {
  return txns
    .filter((t) => !t.deleted && t.type !== 'transfer' && t.date > today)
    .map((t) => ({
      id: `txn:${t.id}`, createdAt: t.createdAt, updatedAt: t.updatedAt, name: t.note || 'Entry', type: t.type as 'income' | 'expense',
      amount: t.amount, currency: t.currency, accountId: t.accountId, categoryId: t.categoryId, startDate: t.date,
      repeat: 'none' as const, certainty: 'sure' as const, handled: [],
    }))
}

export function forecast(now: number, planned: Planned[], rates: Rates, today: Day, horizon: number): Forecast {
  const end = addDays(today, horizon - 1)
  const occ = upcoming(planned, today, end)
  const days: ForecastDay[] = []
  let bal = now
  let hope = now
  for (let i = 0; i < horizon; i++) {
    const date = addDays(today, i)
    const items = occ.filter((o) => (o.overdue ? i === 0 : o.date === date))
    for (const o of items) {
      const v = occBase(o, rates)
      hope += v
      if (!(o.planned.type === 'income' && o.planned.certainty === 'maybe')) bal += v
    }
    days.push({ date, balance: bal, hopeful: hope, items })
  }
  return { now, days }
}

export interface SafeToSpend {
  /** Daily limit for today, before today's spending. */
  dailyLimit: number
  /** What is left of today's limit. */
  leftToday: number
  spentToday: number
  /** Days from today until the period ends (next income or end of week). */
  days: number
  periodEnd: Day
  nextIncome: Occurrence | null
  buffer: number
  lowest: { balance: number; date: Day }
  /** If the projected balance falls below the buffer, by how much and when. */
  shortfall: { amount: number; date: Day; belowZero: boolean } | null
  /** Limit for tomorrow if today's spending stays as it is. */
  tomorrowLimit: number | null
}

/** Unplanned spending today, in PHP. */
export function spentOn(txns: Txn[], rates: Rates, day: Day): number {
  let s = 0
  for (const t of txns) if (!t.deleted && t.type === 'expense' && t.date === day && !t.plannedId && !t.adjustment) s += txnBase(t, rates)
  return s
}

export function safeToSpend(args: {
  now: number
  txns: Txn[]
  planned: Planned[]
  rates: Rates
  today: Day
  buffer: number
  periodMode: Settings['periodMode']
}): SafeToSpend {
  const { now, txns, planned, rates, today, buffer, periodMode } = args
  const spentToday = spentOn(txns, rates, today)
  // Start of today: add back today's unplanned spending so the limit doesn't shrink as you spend.
  const start = now + spentToday
  const fc = forecast(start, planned, rates, today, 62)

  let nextIncome: Occurrence | null = null
  for (const d of fc.days.slice(1)) {
    const inc = d.items.find((o) => o.planned.type === 'income' && o.planned.certainty !== 'maybe')
    if (inc) {
      nextIncome = inc
      break
    }
  }

  let periodEnd: Day
  if (periodMode === 'weekly' || !nextIncome) {
    // Through Sunday of this week.
    const wd = weekday(today)
    periodEnd = addDays(today, wd === 0 ? 0 : 7 - wd)
  } else {
    periodEnd = addDays(nextIncome.date, -1)
  }
  const days = Math.max(1, diffDays(periodEnd, today) + 1)
  const window = fc.days.slice(0, days)
  let lowest = { balance: window[0].balance, date: window[0].date }
  for (const d of window) if (d.balance < lowest.balance) lowest = { balance: d.balance, date: d.date }

  const spendable = lowest.balance - buffer
  const dailyLimit = Math.max(0, Math.floor(spendable / days / 100) * 100)
  const leftToday = dailyLimit - spentToday

  let shortfall: SafeToSpend['shortfall'] = null
  // Look at the period and the following week for dips below the buffer.
  const horizon = fc.days.slice(0, Math.max(days, 14))
  for (const d of horizon) {
    const after = d.balance - spentToday
    if (after < buffer) {
      let low = after
      let lowDate = d.date
      for (const e of horizon) if (e.date >= d.date && e.balance - spentToday < low) {
        low = e.balance - spentToday
        lowDate = e.date
      }
      shortfall = low < 0 ? { amount: -low, date: lowDate, belowZero: true } : { amount: buffer - low, date: lowDate, belowZero: false }
      break
    }
  }

  const tomorrowLimit = days > 1 ? Math.max(0, Math.floor((spendable - spentToday) / (days - 1) / 100) * 100) : null

  return { dailyLimit, leftToday, spentToday, days, periodEnd, nextIncome, buffer, lowest, shortfall, tomorrowLimit }
}

/**
 * The money Safe to spend works from. Savings accounts are set aside, so their
 * balance and their planned items don't count (unless savings is all there is).
 */
export function spendingMoney(accounts: Account[], balances: Record<string, number>, rates: Rates, planned: Planned[]): { now: number; planned: Planned[] } {
  const spend = accounts.some((a) => a.type !== 'savings') ? accounts.filter((a) => a.type !== 'savings') : accounts
  const ids = new Set(spend.map((a) => a.id))
  return { now: totalInBase(spend, balances, rates), planned: planned.filter((p) => ids.has(p.accountId)) }
}
