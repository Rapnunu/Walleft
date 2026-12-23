import { addDays, diffDays, weekday, type Day } from './dates'
import { toBase } from './money'
import { balancesOf, envelopeStatuses, everydayAccounts, everydayTxns, heldIn, type EnvelopeBalances } from './envelopes'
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
 * Needs with their own envelope are left out, because that money is already set aside.
 */
export function autoBuffer(txns: Txn[], categories: Category[], rates: Rates, today: Day): number {
  const live = txns.filter((t) => !t.deleted)
  if (!hasHistory(live, today)) return DEFAULT_BUFFER
  const needs = new Set(categories.filter((c) => c.group === 'need' && !c.envelope).map((c) => c.id))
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

/** True once entries go back at least 14 days. */
function hasHistory(txns: Txn[], today: Day): boolean {
  return txns.some((t) => !t.deleted && diffDays(today, t.date) >= 14)
}

/** Average unplanned spending per day over the last 30 days before today, or null without enough history. */
export function usualDaily(txns: Txn[], rates: Rates, today: Day): number | null {
  if (!hasHistory(txns, today)) return null
  const from = addDays(today, -30)
  let spent = 0
  for (const t of txns) {
    if (!t.deleted && t.type === 'expense' && !t.adjustment && !t.plannedId && t.date >= from && t.date < today) spent += txnBase(t, rates)
  }
  return spent > 0 ? Math.round(spent / 30) : null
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
  /** Unplanned spending today that came from free money, not from an envelope. */
  spentToday: number
  /** Unplanned spending today that envelopes covered. */
  spentFromEnvelopes: number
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
  /** True when the limit was held near usual spending instead of using up everything. */
  capped: boolean
  /** Left over at the end of the period even after spending the full limit every day. */
  extra: number
  /** How the limit was worked out, as of the start of today. */
  parts: { everyday: number; envelopes: number; bills: number; spendable: number }
}

/** Unplanned spending today, in PHP. */
export function spentOn(txns: Txn[], rates: Rates, day: Day): number {
  let s = 0
  for (const t of txns) if (isUnplannedOn(t, day)) s += txnBase(t, rates)
  return s
}

const isUnplannedOn = (t: Txn, day: Day) => !t.deleted && t.type === 'expense' && t.date === day && !t.plannedId && !t.adjustment

/** The part of today's unplanned spending that didn't fit in its envelope, or had none. */
function spentFromFree(txns: Txn[], rates: Rates, day: Day, envelopes: EnvelopeBalances): number {
  const byCat = new Map<string, number>()
  for (const t of txns) if (isUnplannedOn(t, day)) byCat.set(t.categoryId ?? '', (byCat.get(t.categoryId ?? '') ?? 0) + txnBase(t, rates))
  let free = 0
  for (const [id, spent] of byCat) {
    const left = envelopes[id]
    if (left === undefined) free += spent
    else free += Math.max(0, -left) - Math.max(0, -(left + spent))
  }
  return free
}

const REPEAT_DAYS: Record<Planned['repeat'], number | null> = { none: null, weekly: 7, biweekly: 14, semimonthly: 15, monthly: 30 }

/** Room above usual spending, so an ordinary busy day still fits. */
const USUAL_ROOM = 1.5

const floorPeso = (v: number) => Math.max(0, Math.floor(v / 100) * 100)

export function safeToSpend(args: {
  now: number
  txns: Txn[]
  planned: Planned[]
  rates: Rates
  today: Day
  buffer: number
  periodMode: Settings['periodMode']
  /** What is left in each envelope, by category id. */
  envelopes?: EnvelopeBalances
}): SafeToSpend {
  const { now, txns, planned, rates, today, buffer, periodMode, envelopes = {} } = args
  const spentAll = spentOn(txns, rates, today)
  const spentToday = spentFromFree(txns, rates, today, envelopes)
  // Start of today: add back today's unplanned spending so the limit doesn't shrink as you spend.
  const fc = forecast(now + spentAll, planned, rates, today, 62)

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

  // Free money each day: the balance minus what envelopes hold. A planned bill is paid
  // from its envelope first, so money set aside for it is not taken off twice.
  const held: EnvelopeBalances = { ...envelopes }
  const freeStart = now + spentToday - heldIn(envelopes)
  let lowest = { balance: Infinity, date: today }
  for (const d of fc.days.slice(0, days)) {
    for (const o of d.items) {
      const id = o.planned.categoryId
      if (o.planned.type === 'expense' && id && id in held) held[id] += occBase(o, rates)
    }
    const free = d.balance - spentAll + spentToday - heldIn(held)
    if (free < lowest.balance) lowest = { balance: free, date: d.date }
  }

  const spendable = lowest.balance - buffer
  // A payday that is close must not turn into "spend it all": hold the limit near usual
  // spending, or near what the income gives per day while there is no history yet.
  const usual = usualDaily(txns, rates, today)
  const every = nextIncome ? REPEAT_DAYS[nextIncome.planned.repeat] : null
  const cap = usual !== null ? usual * USUAL_ROOM
    : every ? Math.max(0, occBase(nextIncome!, rates)) / every
    : nextIncome ? Infinity : spendable / 7
  const even = floorPeso(spendable / days)
  const dailyLimit = Math.min(even, floorPeso(cap))
  const leftToday = dailyLimit - spentToday
  const capped = dailyLimit < even
  const extra = capped ? floorPeso(spendable - Math.max(dailyLimit, spentToday) - dailyLimit * (days - 1)) : 0

  let shortfall: SafeToSpend['shortfall'] = null
  // Look at the period and the following week for dips below the buffer.
  const horizon = fc.days.slice(0, Math.max(days, 14))
  for (const d of horizon) {
    const after = d.balance - spentAll
    if (after < buffer) {
      let low = after
      let lowDate = d.date
      for (const e of horizon) if (e.date >= d.date && e.balance - spentAll < low) {
        low = e.balance - spentAll
        lowDate = e.date
      }
      shortfall = low < 0 ? { amount: -low, date: lowDate, belowZero: true } : { amount: buffer - low, date: lowDate, belowZero: false }
      break
    }
  }

  const tomorrowLimit = days > 1 ? Math.min(floorPeso(cap), floorPeso((spendable - spentToday) / (days - 1))) : null

  return {
    dailyLimit, leftToday, spentToday, spentFromEnvelopes: spentAll - spentToday, days, periodEnd, nextIncome, buffer, lowest, shortfall, tomorrowLimit, capped, extra,
    parts: { everyday: now + spentToday, envelopes: heldIn(envelopes), bills: Math.max(0, freeStart - lowest.balance), spendable: Math.max(0, spendable) },
  }
}

/**
 * The money the daily limit works from. Savings accounts are protected: their
 * balance, entries and planned items never count, even when savings is all there is.
 */
export function spendingMoney(accounts: Account[], balances: Record<string, number>, rates: Rates, planned: Planned[]): { now: number; planned: Planned[] } {
  const spend = everydayAccounts(accounts)
  const ids = new Set(spend.map((a) => a.id))
  return { now: totalInBase(spend, balances, rates), planned: planned.filter((p) => ids.has(p.accountId)) }
}

/** Everyday money, savings and envelopes, and the daily limit that follows from them. */
export function moneyToday(args: {
  accounts: Account[]
  balances: Record<string, number>
  categories: Category[]
  txns: Txn[]
  planned: Planned[]
  rates: Rates
  today: Day
  bufferOverride: number | null
  periodMode: Settings['periodMode']
}) {
  const { accounts, balances, categories, rates, today, bufferOverride, periodMode } = args
  const spend = spendingMoney(accounts, balances, rates, args.planned)
  const txns = everydayTxns(args.txns, accounts)
  const envelopes = envelopeStatuses(categories, txns, rates, today)
  const left = balancesOf(envelopes)
  const buffer = bufferOverride ?? autoBuffer(txns, categories, rates, today)
  const safe = safeToSpend({ now: spend.now, txns, planned: spend.planned, rates, today, buffer, periodMode, envelopes: left })
  const inEnvelopes = heldIn(left)
  return {
    safe, buffer, envelopes, everyday: spend.now, inEnvelopes,
    /** Everyday money not in any envelope. Below zero when envelopes hold more than there is. */
    unassigned: spend.now - inEnvelopes,
    savings: totalInBase(accounts.filter((a) => a.type === 'savings'), balances, rates),
  }
}
