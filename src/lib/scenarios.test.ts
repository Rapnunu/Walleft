// Scenario tests for the forecast, safe-to-spend and recommendations.
import { describe, expect, it } from 'vitest'
import { addDays, weekday } from './dates'
import { occurrences, upcoming } from './schedule'
import { accountBalances, autoBuffer, DEFAULT_BUFFER, forecast, safeToSpend, totalInBase } from './forecast'
import { buildTips } from './tips'
import { budgets } from './insights'
import type { Account, Category, Planned, Txn } from './types'

const base = { createdAt: 0, updatedAt: 0 }
const acct = (id: string, opening: number, currency = 'PHP', type: Account['type'] = 'cash'): Account => ({ ...base, id, name: id, type, currency, openingBalance: opening })
const plan = (p: Partial<Planned> & Pick<Planned, 'id' | 'type' | 'amount' | 'startDate'>): Planned => ({
  ...base, name: p.id, currency: 'PHP', accountId: 'cash', repeat: 'none', certainty: 'sure', handled: [], ...p,
})
const txn = (t: Partial<Txn> & Pick<Txn, 'id' | 'type' | 'amount' | 'date'>): Txn => ({ ...base, currency: 'PHP', accountId: 'cash', ...t })
const cat = (id: string, group: Category['group'], monthlyBudget?: number): Category => ({ ...base, id, name: id, group, icon: '', monthlyBudget })
const P = (pesos: number) => pesos * 100

const TODAY = '2026-12-22' // a Tuesday

function run(opts: { accounts?: Account[]; txns?: Txn[]; planned?: Planned[]; categories?: Category[]; rates?: Record<string, number>; today?: Day; buffer?: number; periodMode?: 'income' | 'weekly' }) {
  const today = opts.today ?? TODAY
  const accounts = opts.accounts ?? [acct('cash', P(3000))]
  const txns = opts.txns ?? []
  const planned = opts.planned ?? []
  const categories = opts.categories ?? []
  const rates = opts.rates ?? {}
  const balances = accountBalances(accounts, txns, today)
  const now = totalInBase(accounts, balances, rates)
  const safe = safeToSpend({ now, txns, planned, rates, today, buffer: opts.buffer ?? DEFAULT_BUFFER, periodMode: opts.periodMode ?? 'income' })
  const tips = buildTips({ today, safe, accounts, balances, txns, planned, categories, rates })
  return { now, safe, tips, balances }
}
type Day = string

describe('safe to spend', () => {
  it('new user with no income planned spreads the money over today and the next 30 days', () => {
    const { safe } = run({})
    expect(safe.days).toBe(31)
    expect(safe.dailyLimit).toBe(P(80)) // (3000 - 500) / 31, rounded down to whole pesos
    expect(safe.nextIncome).toBeNull()
  })
  it('on a Sunday the week period is one day', () => {
    const sunday = '2026-12-27'
    expect(weekday(sunday)).toBe(0)
    const { safe } = run({ today: sunday, periodMode: 'weekly' })
    expect(safe.days).toBe(1)
    expect(safe.dailyLimit).toBe(P(80)) // not all ₱2,500 at once
  })
  it('weekly allowance tomorrow: the limit can be kept up for a month', () => {
    const { safe } = run({ planned: [plan({ id: 'allow', type: 'income', amount: P(3000), startDate: addDays(TODAY, 1), repeat: 'weekly' })] })
    expect(safe.days).toBe(1)
    // Just before the payday in 29 days: (2500 + 4 × 3000) / 29. Not all ₱2,500 that is free.
    expect(safe.dailyLimit).toBe(P(500))
    expect(safe.ahead).toEqual({ date: addDays(TODAY, 28), days: 29, spendable: P(14500) })
  })
  it('a bill before payday lowers the limit, one the next income easily covers does not', () => {
    const payday = addDays(TODAY, 5)
    const before = run({ planned: [plan({ id: 'pay', type: 'income', amount: P(5000), startDate: payday, repeat: 'weekly' }), plan({ id: 'rent', type: 'expense', amount: P(1000), startDate: addDays(TODAY, 2) })] })
    const after = run({ planned: [plan({ id: 'pay', type: 'income', amount: P(5000), startDate: payday, repeat: 'weekly' }), plan({ id: 'rent', type: 'expense', amount: P(1000), startDate: addDays(TODAY, 7) })] })
    expect(before.safe.dailyLimit).toBe(P(300)) // (3000 - 1000 - 500) / 5
    expect(after.safe.dailyLimit).toBe(P(500)) // (3000 - 500) / 5
  })
  it('"maybe" income is not counted as the next payday or in the balance', () => {
    const { safe } = run({ planned: [plan({ id: 'client', type: 'income', amount: P(8000), startDate: addDays(TODAY, 2), certainty: 'maybe' })] })
    expect(safe.nextIncome).toBeNull()
    expect(safe.lowest.balance).toBe(P(3000))
  })
  it('"likely" income counts', () => {
    const { safe } = run({ planned: [plan({ id: 'client', type: 'income', amount: P(8000), startDate: addDays(TODAY, 2), certainty: 'likely' })] })
    expect(safe.nextIncome?.planned.id).toBe('client')
  })
  it('limit never goes negative when money is below the buffer', () => {
    const { safe } = run({ accounts: [acct('cash', P(300))] })
    expect(safe.dailyLimit).toBe(0)
    expect(safe.leftToday).toBe(0)
  })
  it('zero accounts does not crash', () => {
    const { safe, tips } = run({ accounts: [] })
    expect(safe.dailyLimit).toBe(0)
    expect(Array.isArray(tips)).toBe(true)
  })
  it("today's spending does not shrink today's limit, and tomorrow's limit adjusts", () => {
    const txns = [txn({ id: 'lunch', type: 'expense', amount: P(200), date: TODAY })]
    const { safe } = run({ txns, planned: [plan({ id: 'pay', type: 'income', amount: P(5000), startDate: addDays(TODAY, 5), repeat: 'weekly' })] })
    expect(safe.dailyLimit).toBe(P(500))
    expect(safe.leftToday).toBe(P(300))
    expect(safe.tomorrowLimit).toBe(P(575)) // (2500 spendable - 200 spent) / 4 days left
  })
  it('income that is late is not counted until it is recorded', () => {
    const { safe } = run({ planned: [plan({ id: 'late', type: 'income', amount: P(1000), startDate: addDays(TODAY, -3) })] })
    expect(safe.lowest.balance).toBe(P(3000))
  })
  it('handled occurrences are not counted again', () => {
    const p = plan({ id: 'allow', type: 'income', amount: P(1000), startDate: addDays(TODAY, -7), repeat: 'weekly', handled: [addDays(TODAY, -7)] })
    const fc = forecast(P(3000), [p], {}, TODAY, 8)
    // Last week's is handled, and today's hasn't arrived yet.
    expect([fc.days[0].balance, fc.days[0].hopeful]).toEqual([P(3000), P(4000)])
    expect([fc.days[7].balance, fc.days[7].hopeful]).toEqual([P(4000), P(5000)])
  })
  it('a planned expense paid from a USD account uses the exchange rate', () => {
    const accounts = [acct('cash', P(3000)), acct('usd', 10000, 'USD')]
    const { now } = run({ accounts, rates: { USD: 58 } })
    expect(now).toBe(P(3000) + P(5800))
  })
  it('a USD account without a rate is left out rather than counted wrong', () => {
    const { now } = run({ accounts: [acct('cash', P(3000)), acct('usd', 10000, 'USD')] })
    expect(now).toBe(P(3000))
  })
  it('weekly mode ignores payday and uses the week', () => {
    const { safe } = run({ periodMode: 'weekly', planned: [plan({ id: 'pay', type: 'income', amount: P(5000), startDate: addDays(TODAY, 2) })] })
    expect(safe.days).toBe(6)
  })
})

describe('schedules', () => {
  it('monthly on the 31st lands on the last day of short months', () => {
    const p = plan({ id: 'm', type: 'expense', amount: 1, startDate: '2027-01-31', repeat: 'monthly' })
    expect(occurrences(p, '2027-01-01', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })
  it('semimonthly pays on the 15th and 30th, or Feb 28', () => {
    const p = plan({ id: 's', type: 'income', amount: 1, startDate: '2027-01-20', repeat: 'semimonthly' })
    expect(occurrences(p, '2027-01-01', '2027-03-20')).toEqual(['2027-01-30', '2027-02-15', '2027-02-28', '2027-03-15'])
  })
  it('biweekly steps two weeks and respects the end date', () => {
    const p = plan({ id: 'b', type: 'income', amount: 1, startDate: '2027-01-01', repeat: 'biweekly', endDate: '2027-02-01' })
    expect(occurrences(p, '2026-12-01', '2027-03-01')).toEqual(['2027-01-01', '2027-01-15', '2027-01-29'])
  })
  it('deleted plans are ignored', () => {
    expect(upcoming([plan({ id: 'x', type: 'expense', amount: 1, startDate: TODAY, deleted: true })], TODAY, addDays(TODAY, 3))).toEqual([])
  })
  it('crosses the new year', () => {
    const p = plan({ id: 'w', type: 'income', amount: 1, startDate: '2026-12-28', repeat: 'weekly' })
    expect(occurrences(p, '2026-12-22', '2027-01-12')).toEqual(['2026-12-28', '2027-01-04', '2027-01-11'])
  })
})

describe('buffer', () => {
  it('uses ₱500 until there are 14 days of history', () => {
    const cats = [cat('food', 'need')]
    expect(autoBuffer([txn({ id: 'a', type: 'expense', amount: P(100), date: addDays(TODAY, -5), categoryId: 'food' })], cats, {}, TODAY)).toBe(DEFAULT_BUFFER)
  })
  it('is 7 days of average need spending once there is history', () => {
    const cats = [cat('food', 'need'), cat('fun', 'want')]
    const txns = [
      txn({ id: 'old', type: 'expense', amount: P(1), date: addDays(TODAY, -20), categoryId: 'food' }),
      txn({ id: 'f', type: 'expense', amount: P(2999), date: addDays(TODAY, -2), categoryId: 'food' }),
      txn({ id: 'w', type: 'expense', amount: P(9000), date: addDays(TODAY, -2), categoryId: 'fun' }),
    ]
    expect(autoBuffer(txns, cats, {}, TODAY)).toBe(P(1050)) // 3000 over the 20 days there are entries for, × 7
  })
})

describe('recommendations', () => {
  const kinds = (tips: { kind: string }[]) => tips.map((t) => t.kind)

  it('no tips for a healthy new user', () => {
    expect(run({}).tips).toEqual([])
  })
  it('warns when a planned bill will take you below zero, and names the date in plain words', () => {
    const { tips } = run({ planned: [plan({ id: 'tuition', type: 'expense', amount: P(5000), startDate: addDays(TODAY, 1) })] })
    expect(kinds(tips)).toContain('shortfall')
    const t = tips.find((x) => x.kind === 'shortfall')!
    expect(t.text).toBe("You'll be ₱2,000 short tomorrow.")
  })
  it('says "today" in lower case when the dip is today', () => {
    const { tips } = run({ accounts: [acct('cash', P(300))] })
    expect(tips.find((x) => x.kind === 'shortfall')!.text).toBe("You'll dip ₱200 below your buffer today.")
  })
  it('suggests moving money when a bill account is short but another account has it', () => {
    const accounts = [acct('cash', P(5000)), acct('gcash', P(100), 'PHP', 'ewallet')]
    const { tips } = run({ accounts, planned: [plan({ id: 'Load', name: 'Load', type: 'expense', amount: P(300), startDate: addDays(TODAY, 2), accountId: 'gcash' })] })
    const t = tips.find((x) => x.kind === 'bill-short')!
    expect(t.actionLabel).toBe('Move ₱200 from cash')
    expect(t.action).toEqual({ kind: 'add', preset: { type: 'transfer', amount: P(200), accountId: 'cash', toAccountId: 'gcash' } })
  })
  it('flags overspending today with tomorrow\'s new limit', () => {
    const txns = [txn({ id: 'shoes', type: 'expense', amount: P(1000), date: TODAY })]
    const { tips, safe } = run({ txns, planned: [plan({ id: 'pay', type: 'income', amount: P(5000), startDate: addDays(TODAY, 5), repeat: 'weekly' })] })
    expect(safe.dailyLimit).toBe(P(500))
    const t = tips.find((x) => x.kind === 'overspent')!
    expect(t.text).toBe("You're ₱500 over today. Tomorrow's limit drops to ₱375.")
  })
  it('suggests saving leftover money on the last day before income', () => {
    const accounts = [acct('cash', P(3000)), acct('piggy', 0, 'PHP', 'savings')]
    const { tips } = run({ accounts, planned: [plan({ id: 'pay', type: 'income', amount: P(3000), startDate: addDays(TODAY, 1), repeat: 'weekly' })] })
    const t = tips.find((x) => x.kind === 'leftover')!
    expect(t.actionLabel).toBe('Move it to piggy')
  })
  it('budget: over, nearly used, and pace warnings', () => {
    const cats = [cat('food', 'need', P(1000)), cat('fun', 'want', P(1000)), cat('shop', 'want', P(1000))]
    const txns = [
      txn({ id: 'a', type: 'expense', amount: P(1200), date: '2026-12-10', categoryId: 'food' }),
      txn({ id: 'b', type: 'expense', amount: P(850), date: '2026-12-10', categoryId: 'fun' }),
    ]
    const b = budgets(txns, cats, {}, TODAY)
    expect(b.map((x) => [x.category.id, x.state])).toEqual([['food', 'over'], ['fun', 'warning'], ['shop', 'ok']])
    expect(run({ txns, categories: cats }).tips.find((x) => x.kind === 'budget')!.text).toBe('food is ₱200 over its ₱1,000 budget this month.')
  })
  it('does not warn about pace in the first days of the month', () => {
    const cats = [cat('food', 'need', P(3000))]
    const txns = [txn({ id: 'a', type: 'expense', amount: P(800), date: '2027-01-02', categoryId: 'food' })]
    expect(budgets(txns, cats, {}, '2027-01-02')[0].state).toBe('ok')
    // A week in, the same pace does warn.
    expect(budgets(txns, cats, {}, '2027-01-08')[0].state).toBe('warning')
  })
  it('spots a monthly bill typed by hand three times', () => {
    const txns = [0, 30, 60].map((d, i) => txn({ id: `n${i}`, type: 'expense', amount: P(549), date: addDays(TODAY, -d), note: 'Netflix' }))
    const t = run({ txns }).tips.find((x) => x.kind === 'recurring')!
    expect(t.text).toBe('Netflix ₱549 looks monthly.')
  })
  it('ignores daily habits like fare', () => {
    const txns = [0, 1, 2, 3].map((d) => txn({ id: `f${d}`, type: 'expense', amount: P(13), date: addDays(TODAY, -d), note: 'Jeep' }))
    expect(run({ txns }).tips.find((x) => x.kind === 'recurring')).toBeUndefined()
  })
  it('does not suggest planning something already planned', () => {
    const txns = [0, 30, 60].map((d, i) => txn({ id: `n${i}`, type: 'expense', amount: P(549), date: addDays(TODAY, -d), note: 'Netflix' }))
    const planned = [plan({ id: 'nf', name: 'Netflix', type: 'expense', amount: P(549), startDate: addDays(TODAY, 20), repeat: 'monthly' })]
    expect(run({ txns, planned }).tips.find((x) => x.kind === 'recurring')).toBeUndefined()
  })
})
