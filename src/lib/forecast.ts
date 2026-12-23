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
 * Balance of each account in its own currency (minor units). Entries dated
 * after `asOf` are left out; the forecast picks them up on their date instead.
 */
export function accountBalances(accounts: Account[], txns: Txn[], asOf?: Day): Record<string, number> {
  const bal: Record<string, number> = {}
  for (const a of accounts) if (!a.deleted) bal[a.id] = a.openingBalance
  for (const t of txns) {
    if (t.deleted) continue
    if (asOf && t.date > asOf) continue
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
 * Buffer: 7 days of average spending on needs over the last 30 days, or since the first entry.
 * Falls back to ₱500 until there are 14 days of history.
 * Needs with their own envelope are left out, because that money is already set aside.
 */
export function autoBuffer(txns: Txn[], categories: Category[], rates: Rates, today: Day): number {
  const live = txns.filter((t) => !t.deleted)
  const span = historyDays(live, today)
  if (span === null) return DEFAULT_BUFFER
  const needs = new Set(categories.filter((c) => c.group === 'need' && !c.envelope).map((c) => c.id))
  const from = addDays(today, -30)
  let spent = 0
  for (const t of live) {
    if (t.type === 'expense' && t.date >= from && t.date < today && t.categoryId && needs.has(t.categoryId)) {
      spent += txnBase(t, rates)
    }
  }
  // Whole pesos: a buffer of ₱1,791 reads better than ₱1,791.77.
  return Math.round((spent / span) * 7 / 100) * 100
}

/** Full days of entries to average over, up to 30, or null until they go back at least 14 days. */
function historyDays(txns: Txn[], today: Day): number | null {
  let days = 0
  for (const t of txns) if (!t.deleted) days = Math.max(days, diffDays(today, t.date))
  return days >= 14 ? Math.min(30, days) : null
}

/** Average unplanned spending per day over the last 30 days before today, or null without enough history. */
export function usualDaily(txns: Txn[], rates: Rates, today: Day): number | null {
  const span = historyDays(txns, today)
  if (span === null) return null
  const from = addDays(today, -30)
  let spent = 0
  for (const t of txns) {
    if (!t.deleted && t.type === 'expense' && !t.adjustment && !t.plannedId && t.date >= from && t.date < today) spent += txnBase(t, rates)
  }
  return spent > 0 ? Math.round(spent / span) : null
}

export interface ForecastDay {
  date: Day
  /** Projected balance at the end of the day (cautious: sure + likely income that isn't late). */
  balance: number
  /** The same, counting "maybe" income and income that is due but not received yet. */
  hopeful: number
  /** Planned income and bills that change `balance` on this day. */
  income: number
  bills: number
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

const MOVE = 'txn:move:'

/**
 * Future-dated entries, shaped like one-off planned items for the forecast. A move into or
 * out of savings changes everyday money, so it is included; other moves change nothing.
 */
export function futureAsPlanned(txns: Txn[], today: Day, accounts: Account[] = []): Planned[] {
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const isSavings = (id?: string) => !!id && byId.get(id)?.type === 'savings'
  const out: Planned[] = []
  for (const t of txns) {
    if (t.deleted || t.date <= today) continue
    const row = { createdAt: t.createdAt, updatedAt: t.updatedAt, startDate: t.date, repeat: 'none' as const, certainty: 'sure' as const, handled: [] }
    if (t.type !== 'transfer') {
      out.push({ ...row, id: `txn:${t.id}`, name: t.note || 'Entry', type: t.type, amount: t.amount, currency: t.currency, accountId: t.accountId, categoryId: t.categoryId })
    } else if (!isSavings(t.accountId) && isSavings(t.toAccountId)) {
      out.push({ ...row, id: MOVE + t.id, name: t.note || 'To savings', type: 'expense', amount: t.amount, currency: t.currency, accountId: t.accountId })
    } else if (isSavings(t.accountId) && t.toAccountId && !isSavings(t.toAccountId)) {
      out.push({ ...row, id: MOVE + t.id, name: t.note || 'From savings', type: 'income', amount: t.toAmount ?? t.amount, currency: byId.get(t.toAccountId)?.currency ?? t.currency, accountId: t.toAccountId })
    }
  }
  return out
}

/** Income that is due today or late. It isn't money yet, so it waits until it is marked as received. */
export const isAwaited = (o: Occurrence, today: Day): boolean => o.planned.type === 'income' && o.date <= today

export interface ForecastOptions {
  /** Everyday spending to expect each day, on top of planned items. */
  daily?: number
  /** Already spent today, so today isn't counted twice. */
  spentToday?: number
  /** Accounts whose planned items change the balance. Others are listed but not counted. */
  accountIds?: ReadonlySet<string>
}

export function forecast(now: number, planned: Planned[], rates: Rates, today: Day, horizon: number, opts: ForecastOptions = {}): Forecast {
  const { daily = 0, spentToday = 0, accountIds } = opts
  const end = addDays(today, horizon - 1)
  const occ = upcoming(planned, today, end)
  const days: ForecastDay[] = []
  let bal = now
  let hope = now
  for (let i = 0; i < horizon; i++) {
    const date = addDays(today, i)
    const items = occ.filter((o) => (o.overdue ? i === 0 : o.date === date))
    const spend = i === 0 ? Math.max(0, daily - spentToday) : daily
    let income = 0
    let bills = 0
    bal -= spend
    hope -= spend
    for (const o of items) {
      if (accountIds && !accountIds.has(o.planned.accountId)) continue
      const v = occBase(o, rates)
      hope += v
      if (!(o.planned.type === 'income' && (o.planned.certainty === 'maybe' || isAwaited(o, today)))) {
        bal += v
        if (v > 0) income += v
        else bills -= v
      }
    }
    days.push({ date, balance: bal, hopeful: hope, income, bills, items })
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
  /** Days from today until the period ends (next income, end of week, or 30 days ahead with no income planned). */
  days: number
  periodEnd: Day
  nextIncome: Occurrence | null
  buffer: number
  lowest: { balance: number; date: Day }
  /** If money outside envelopes falls below the buffer, by how much and when. */
  shortfall: { amount: number; date: Day; belowZero: boolean; /** Envelopes hold enough to cover it. */ inEnvelopes: boolean } | null
  /** Limit for tomorrow if today's spending stays as it is. */
  tomorrowLimit: number | null
  /** True when the limit was held near usual spending instead of using up everything. */
  capped: boolean
  /** Spare money: not needed in the next 30 days even after spending the full limit every day. */
  extra: number
  /** Set when a day after the period holds the limit down, such as rent the next income can't cover. */
  ahead: { date: Day; days: number; spendable: number } | null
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

/** Today and the next 30 days: long enough to include every monthly bill once. */
const LOOK_AHEAD = 31

/** Room above usual spending, so an ordinary busy day still fits. */
const USUAL_ROOM = 1.5

const floorPeso = (v: number) => (v === Infinity ? v : Math.max(0, Math.floor(v / 100) * 100))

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
  const fc = forecast(now, planned, rates, today, 62)

  let nextIncome: Occurrence | null = null
  for (const d of fc.days.slice(1)) {
    const inc = d.items.find((o) => o.planned.type === 'income' && o.planned.certainty !== 'maybe' && !o.planned.id.startsWith(MOVE))
    if (inc) {
      nextIncome = inc
      break
    }
  }

  let periodEnd: Day
  if (periodMode === 'weekly') {
    // Through Sunday of this week.
    const wd = weekday(today)
    periodEnd = addDays(today, wd === 0 ? 0 : 7 - wd)
  } else {
    periodEnd = nextIncome ? addDays(nextIncome.date, -1) : addDays(today, LOOK_AHEAD - 1)
  }
  const days = Math.max(1, diffDays(periodEnd, today) + 1)

  // Free money each day: the balance minus what envelopes hold. A planned bill is paid
  // from its envelope first, so money set aside for it is not taken off twice. Today's
  // spending is added back, so the limit doesn't shrink as you spend.
  const held: EnvelopeBalances = { ...envelopes }
  const freeStart = now + spentToday - heldIn(envelopes)
  const free = fc.days.slice(0, Math.max(days, LOOK_AHEAD)).map((d) => {
    for (const o of d.items) {
      const id = o.planned.categoryId
      if (o.planned.type === 'expense' && id && id in held) held[id] += occBase(o, rates)
    }
    return { date: d.date, balance: d.balance + spentToday - heldIn(held), total: d.balance }
  })
  const lowest = free.slice(0, days).reduce((low, d) => (d.balance < low.balance ? d : low))
  const spendable = lowest.balance - buffer

  // The most that can be spent every day, from the day `from` on, without going under the
  // buffer: before the next income, and on every later day that is in view. The later days
  // matter when an income is small, or a big bill comes right after it.
  const perDay = (from: number, spent: number) => {
    const inPeriod = days > from ? (spendable - spent) / (days - from) : Infinity
    let later = Infinity
    let at = -1
    for (let i = days; i < free.length; i++) {
      const v = (free[i].balance - buffer - spent) / (i + 1 - from)
      if (v < later) { later = v; at = i }
    }
    return { inPeriod: floorPeso(inPeriod), later: floorPeso(later), at }
  }

  const even = perDay(0, 0)
  // Even with plenty of money, hold the limit near usual spending.
  const usual = usualDaily(txns, rates, today)
  const cap = usual !== null ? floorPeso(usual * USUAL_ROOM) : Infinity
  const affordable = Math.min(even.inPeriod, even.later)
  const dailyLimit = Math.min(affordable, cap)
  const leftToday = dailyLimit - spentToday
  const capped = dailyLimit < affordable
  const ahead = !capped && even.later < even.inPeriod ? { date: free[even.at].date, days: even.at + 1, spendable: Math.max(0, free[even.at].balance - buffer) } : null
  const spare = Math.min(...free.map((d, i) => d.balance - buffer - Math.max(dailyLimit, spentToday) - dailyLimit * i))
  const extra = capped ? floorPeso(spare) : 0

  let shortfall: SafeToSpend['shortfall'] = null
  const dip = free.findIndex((d) => d.balance - spentToday < buffer)
  if (dip >= 0) {
    const d = free.slice(dip).reduce((low, e) => (e.balance < low.balance ? e : low))
    const low = d.balance - spentToday
    const inEnvelopes = d.total >= buffer
    shortfall = low < 0 ? { amount: -low, date: d.date, belowZero: true, inEnvelopes } : { amount: buffer - low, date: d.date, belowZero: false, inEnvelopes }
  }

  const next = perDay(1, spentToday)
  const tomorrowLimit = days > 1 ? Math.min(cap, next.inPeriod, next.later) : null

  return {
    dailyLimit, leftToday, spentToday, spentFromEnvelopes: spentAll - spentToday, days, periodEnd, nextIncome, buffer, lowest: { balance: lowest.balance, date: lowest.date }, shortfall, tomorrowLimit, capped, extra, ahead,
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
  /** What to expect a normal day to cost. Until there is history, assume the limit is used up. */
  const perDay = usualDaily(txns, rates, today)
  const usual = perDay === null ? null : Math.round(perDay / 100) * 100
  return {
    safe, buffer, envelopes, usual,
    /** Everyday money ahead, with planned items and everyday spending. Savings are left out. */
    outlook: (horizon: number) => forecast(spend.now, args.planned, rates, today, horizon, {
      daily: usual ?? safe.dailyLimit, spentToday: spentOn(txns, rates, today), accountIds: new Set(everydayAccounts(accounts).map((a) => a.id)),
    }), everyday: spend.now, inEnvelopes,
    /** Everyday money not in any envelope. Below zero when envelopes hold more than there is. */
    unassigned: spend.now - inEnvelopes,
    savings: totalInBase(accounts.filter((a) => a.type === 'savings'), balances, rates),
  }
}
