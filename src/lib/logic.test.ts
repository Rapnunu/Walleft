import { describe, expect, it } from 'vitest'
import { addDays, addMonths, diffDays, label } from './dates'
import { formatMoney, toMinor } from './money'
import { findPlannedMatch, occurrences, upcoming } from './schedule'
import { accountBalances, autoBuffer, DEFAULT_BUFFER, forecast, futureAsPlanned, safeToSpend, spentOn, totalInBase } from './forecast'
import { buildTips, visibleTips } from './tips'
import { parseRates } from './fx'
import { budgets, period, previous, summarize } from './insights'
import type { Account, Category, Planned, Txn } from './types'

const base = { createdAt: 0, updatedAt: 0 }
const acct = (id: string, opening: number, currency = 'PHP', type: Account['type'] = 'cash'): Account => ({ ...base, id, name: id, type, currency, openingBalance: opening })
const plan = (p: Partial<Planned> & Pick<Planned, 'id' | 'type' | 'amount' | 'startDate'>): Planned => ({
  ...base, name: p.id, currency: 'PHP', accountId: 'cash', repeat: 'none', certainty: 'sure', handled: [], ...p,
})
const txn = (t: Partial<Txn> & Pick<Txn, 'id' | 'type' | 'amount' | 'date'>): Txn => ({ ...base, currency: 'PHP', accountId: 'cash', ...t })

describe('dates', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(diffDays('2027-01-02', '2026-12-30')).toBe(3)
  })
  it('clamps month ends', () => {
    expect(addMonths('2026-01-31', 1, 31)).toBe('2026-02-28')
  })
  it('labels relative days', () => {
    expect(label('2026-12-18', '2026-12-18')).toBe('Today')
    expect(label('2026-12-19', '2026-12-18')).toBe('Tomorrow')
  })
})

describe('money', () => {
  it('parses and formats pesos', () => {
    expect(toMinor('1,234.50')).toBe(123450)
    expect(formatMoney(123450)).toBe('₱1,234.50')
    expect(formatMoney(-30000)).toBe('−₱300')
    expect(formatMoney(5000, 'PHP', { hide: true })).toBe('₱••••')
  })
})

describe('schedule', () => {
  it('repeats weekly', () => {
    const p = plan({ id: 'a', type: 'income', amount: 1, startDate: '2026-12-04', repeat: 'weekly' })
    expect(occurrences(p, '2026-12-10', '2026-12-31')).toEqual(['2026-12-11', '2026-12-18', '2026-12-25'])
  })
  it('pays on the 15th and 30th, and the 28th in February', () => {
    const p = plan({ id: 's', type: 'income', amount: 1, startDate: '2027-01-01', repeat: 'semimonthly' })
    expect(occurrences(p, '2027-01-01', '2027-02-28')).toEqual(['2027-01-15', '2027-01-30', '2027-02-15', '2027-02-28'])
  })
  it('skips handled dates and pulls overdue items to today', () => {
    const p = plan({ id: 'b', type: 'expense', amount: 1, startDate: '2026-12-10', repeat: 'weekly', handled: ['2026-12-10'] })
    const occ = upcoming([p], '2026-12-18', '2026-12-24')
    expect(occ.map((o) => [o.date, o.overdue])).toEqual([['2026-12-17', true], ['2026-12-24', false]])
  })
})

describe('balances', () => {
  it('handles income, expenses and transfers', () => {
    const accounts = [acct('cash', 100000), acct('gcash', 0, 'PHP', 'ewallet')]
    const txns = [
      txn({ id: '1', type: 'expense', amount: 1300, date: '2026-12-18' }),
      txn({ id: '2', type: 'transfer', amount: 50000, date: '2026-12-18', toAccountId: 'gcash' }),
      txn({ id: '3', type: 'income', amount: 300000, date: '2026-12-18', accountId: 'gcash' }),
    ]
    const bal = accountBalances(accounts, txns)
    expect(bal).toEqual({ cash: 48700, gcash: 350000 })
    expect(totalInBase(accounts, bal, {})).toBe(398700)
  })
  it('converts foreign accounts to PHP', () => {
    const accounts = [acct('usd', 10000, 'USD')]
    expect(totalInBase(accounts, accountBalances(accounts, []), { USD: 58 })).toBe(580000)
  })
})

describe('safe to spend', () => {
  // The worked example from the plan: ₱2,400 now, ₱300 load in 2 days,
  // ₱3,000 allowance in 5 days, ₱500 buffer → ₱320 a day.
  const today = '2026-12-18'
  const planned = [
    plan({ id: 'load', type: 'expense', amount: 30000, startDate: '2026-12-20' }),
    plan({ id: 'allowance', type: 'income', amount: 300000, startDate: '2026-12-23', repeat: 'weekly' }),
  ]
  it('matches the worked example', () => {
    const s = safeToSpend({ now: 240000, txns: [], planned, rates: {}, today, buffer: 50000, periodMode: 'income' })
    expect(s.days).toBe(5)
    expect(s.lowest.balance).toBe(210000)
    expect(s.dailyLimit).toBe(32000)
    expect(s.leftToday).toBe(32000)
    expect(s.shortfall).toBeNull()
  })
  it("doesn't shrink today's limit as you spend, and lowers tomorrow's", () => {
    const txns = [txn({ id: 'x', type: 'expense', amount: 50000, date: today })]
    const s = safeToSpend({ now: 190000, txns, planned, rates: {}, today, buffer: 50000, periodMode: 'income' })
    expect(s.dailyLimit).toBe(32000)
    expect(s.leftToday).toBe(-18000)
    expect(s.tomorrowLimit).toBe(27500)
  })
  it('reports a shortfall before income', () => {
    const s = safeToSpend({ now: 20000, txns: [], planned, rates: {}, today, buffer: 50000, periodMode: 'income' })
    expect(s.dailyLimit).toBe(0)
    expect(s.shortfall).toEqual({ amount: 10000, date: '2026-12-20', belowZero: true, inEnvelopes: false })
  })
  it('ignores "maybe" income in the cautious line', () => {
    const maybe = plan({ id: 'client', type: 'income', amount: 1000000, startDate: '2026-12-19', certainty: 'maybe' })
    const fc = forecast(0, [maybe], {}, today, 3)
    expect(fc.days[1].balance).toBe(0)
    expect(fc.days[1].hopeful).toBe(1000000)
  })
})

describe('auto buffer', () => {
  const cats: Category[] = [
    { ...base, id: 'food', name: 'Food', group: 'need', icon: '' },
    { ...base, id: 'fun', name: 'Fun', group: 'want', icon: '' },
  ]
  it('starts at ₱500 without 2 weeks of history', () => {
    expect(autoBuffer([txn({ id: '1', type: 'expense', amount: 999, date: '2026-12-15', categoryId: 'food' })], cats, {}, '2026-12-18')).toBe(DEFAULT_BUFFER)
  })
  it('is 7 days of average needs spending', () => {
    const txns = [
      txn({ id: '1', type: 'expense', amount: 300000, date: '2026-12-01', categoryId: 'food' }),
      txn({ id: '2', type: 'expense', amount: 900000, date: '2026-12-02', categoryId: 'fun' }),
    ]
    expect(autoBuffer(txns, cats, {}, '2026-12-18')).toBe(123500) // ₱3,000 over 17 days × 7
  })
})

describe('tips', () => {
  const today = '2026-12-18'
  it('warns about a bill the account cannot cover and offers a transfer', () => {
    const accounts = [acct('cash', 500000), acct('gcash', 12000, 'PHP', 'ewallet')]
    const planned = [plan({ id: 'Phone load', type: 'expense', amount: 30000, startDate: '2026-12-19', accountId: 'gcash' })]
    const balances = accountBalances(accounts, [])
    const safe = safeToSpend({ now: 512000, txns: [], planned, rates: {}, today, buffer: 50000, periodMode: 'weekly' })
    const tips = buildTips({ today, safe, accounts, balances, txns: [], planned, categories: [], rates: {} })
    const bill = tips.find((t) => t.kind === 'bill-short')!
    expect(bill.text).toBe('Phone load (₱300) is due tomorrow, but gcash has ₱120.')
    expect(bill.action).toEqual({ kind: 'add', preset: { type: 'transfer', amount: 18000, accountId: 'cash', toAccountId: 'gcash' } })
  })
  it('spots a monthly expense', () => {
    const txns = ['2026-09-10', '2026-10-10', '2026-11-10'].map((date, i) => txn({ id: `n${i}`, type: 'expense', amount: 14900, date, note: 'Netflix' }))
    const safe = safeToSpend({ now: 500000, txns, planned: [], rates: {}, today, buffer: 50000, periodMode: 'weekly' })
    const tips = buildTips({ today, safe, accounts: [acct('cash', 500000)], balances: { cash: 500000 }, txns, planned: [], categories: [], rates: {} })
    expect(tips.map((t) => t.text)).toContain('Netflix ₱149 looks monthly.')
  })
  it('shows at most two and respects dismissals', () => {
    const t = (key: string, kind: 'shortfall' | 'overspent' | 'recurring') => ({ key, kind, text: '', actionLabel: '', action: { kind: 'plan' as const } })
    const tips = [t('a', 'shortfall'), t('b', 'overspent'), t('c', 'recurring')]
    expect(visibleTips(tips, {}, today).map((x) => x.key)).toEqual(['a', 'b'])
    expect(visibleTips(tips, { a: '2026-12-18' }, today).map((x) => x.key)).toEqual(['b', 'c'])
    expect(visibleTips(tips, { a: '2026-12-17', 'kind:overspent': 'forever' }, today).map((x) => x.key)).toEqual(['a', 'c'])
  })
})

describe('fx', () => {
  it('parses both API shapes', () => {
    expect(parseRates({ result: 'success', rates: { USD: 0.017 } })).toEqual({ USD: 0.017 })
    expect(parseRates([{ base: 'PHP', quote: 'USD', rate: 0.017 }])).toEqual({ USD: 0.017 })
  })
})

describe('QA fixes', () => {
  const today = '2026-12-18'
  it('links a hand-logged allowance to the planned one', () => {
    const p = plan({ id: 'allow', type: 'income', amount: 300000, startDate: '2026-12-23', repeat: 'weekly', categoryId: 'allowance' })
    expect(findPlannedMatch([p], { type: 'income', amount: 300000, accountId: 'cash', categoryId: 'allowance', date: '2026-12-22' })).toEqual({ planned: p, date: '2026-12-23' })
    expect(findPlannedMatch([p], { type: 'income', amount: 300000, accountId: 'gcash', categoryId: 'allowance', date: '2026-12-22' })).toBeNull()
    expect(findPlannedMatch([p], { type: 'income', amount: 300000, accountId: 'cash', categoryId: 'allowance', date: '2026-12-18' })).toBeNull()
    expect(findPlannedMatch([{ ...p, handled: ['2026-12-23'] }], { type: 'income', amount: 300000, accountId: 'cash', categoryId: 'allowance', date: '2026-12-23' })).toBeNull()
  })
  it("doesn't count balance adjustments as spending", () => {
    const txns = [txn({ id: 'a', type: 'expense', amount: 10000, date: today, adjustment: true }), txn({ id: 'b', type: 'expense', amount: 500, date: today, categoryId: 'food' })]
    expect(spentOn(txns, {}, today)).toBe(500)
  })
  it('leaves future-dated entries out of the balance and puts them in the forecast', () => {
    const accounts = [acct('cash', 100000)]
    const txns = [txn({ id: 'f', type: 'income', amount: 300000, date: '2026-12-20', note: 'Allowance' })]
    expect(accountBalances(accounts, txns, today)).toEqual({ cash: 100000 })
    const fc = forecast(100000, futureAsPlanned(txns, today), {}, today, 4)
    expect(fc.days.map((d) => d.balance)).toEqual([100000, 100000, 400000, 400000])
  })
})

describe('dashboard', () => {
  const cats: Category[] = [
    { ...base, id: 'food', name: 'Food', group: 'need', icon: '', monthlyBudget: 300000 },
    { ...base, id: 'fun', name: 'Fun', group: 'want', icon: '' },
  ]
  const today = '2026-12-18' // a Friday
  const txns = [
    txn({ id: '1', type: 'expense', amount: 100000, date: '2026-12-15', categoryId: 'food' }),
    txn({ id: '2', type: 'expense', amount: 50000, date: '2026-12-16', categoryId: 'fun' }),
    txn({ id: '3', type: 'expense', amount: 20000, date: '2026-12-10', categoryId: 'food' }),
    txn({ id: '4', type: 'expense', amount: 99999, date: '2026-12-16', adjustment: true }),
    txn({ id: '5', type: 'income', amount: 300000, date: '2026-12-14', categoryId: 'allowance' }),
    txn({ id: '6', type: 'expense', amount: 7000, date: '2026-12-20', categoryId: 'food' }), // future
  ]
  it('finds the week from Monday', () => {
    const p = period('week', today)
    expect([p.from, p.to, p.elapsed]).toEqual(['2026-12-14', '2026-12-20', 5])
    expect(previous(p)).toEqual({ from: '2026-12-07', to: '2026-12-11' })
  })
  it('sums spending without adjustments or future entries', () => {
    const s = summarize(txns, cats, {}, period('week', today), today)
    expect(s.spent).toBe(150000)
    expect(s.received).toBe(300000)
    expect(s.byGroup).toEqual({ need: 100000, want: 50000, savings: 0 })
    expect(s.byCategory.map((c) => [c.category?.id, c.amount])).toEqual([['food', 100000], ['fun', 50000]])
    expect(s.buckets.map((b) => b.amount)).toEqual([0, 100000, 50000, 0, 0, 0, 0])
    expect(s.dailyAverage).toBe(30000) // rounded to whole pesos
  })
  it('uses weekly bars for 90 days', () => {
    const s = summarize(txns, cats, {}, period('90d', today), today)
    expect(s.bucketSize).toBe('week')
    expect(s.buckets.reduce((a, b) => a + b.amount, 0)).toBe(170000)
  })
  it('tracks budgets and projects the month', () => {
    const [b] = budgets(txns, cats, {}, today)
    expect(b.spent).toBe(120000)
    expect(b.projected).toBe(Math.round((120000 / 18) * 31))
    expect(b.state).toBe('ok') // 40% used, on pace for ₱2,067 of ₱3,000
    const tight = cats.map((c) => (c.id === 'food' ? { ...c, monthlyBudget: 150000 } : c))
    expect(budgets(txns, tight, {}, today)[0].state).toBe('warning') // 80% used
    expect(budgets(txns, cats.map((c) => (c.id === 'food' ? { ...c, monthlyBudget: 100000 } : c)), {}, today)[0].state).toBe('over')
  })
})
