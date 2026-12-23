// One test for each way the daily limit or forecast used to give a wrong number.
import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { accountBalances, autoBuffer, futureAsPlanned, moneyToday, usualDaily } from './forecast'
import { findPlannedMatch, occurrences, rescheduled, upcoming } from './schedule'
import { buildTips } from './tips'
import type { Account, Category, Planned, Txn } from './types'

const P = (pesos: number) => pesos * 100
const TODAY = '2026-12-23' // a Wednesday
const base = { createdAt: 0, updatedAt: 0 }
const acct = (id: string, opening: number, type: Account['type'] = 'cash'): Account => ({ ...base, id, name: id, type, currency: 'PHP', openingBalance: opening })
const plan = (id: string, type: Planned['type'], amount: number, inDays: number, p: Partial<Planned> = {}): Planned => ({
  ...base, id, name: id, type, amount, currency: 'PHP', accountId: 'cash', startDate: addDays(TODAY, inDays), repeat: 'none', certainty: 'sure', handled: [], ...p,
})
const txn = (id: string, type: Txn['type'], amount: number, inDays: number, t: Partial<Txn> = {}): Txn => ({ ...base, id, type, amount, currency: 'PHP', accountId: 'cash', date: addDays(TODAY, inDays), ...t })
const daily = (days: number, amount: number) => Array.from({ length: days }, (_, i) => txn(`d${i}`, 'expense', amount, -i - 1, { categoryId: 'food' }))

function run(o: { accounts?: Account[]; txns?: Txn[]; planned?: Planned[]; categories?: Category[]; buffer?: number | null; today?: string }) {
  const { accounts = [acct('cash', P(5000))], txns = [], planned = [], categories = [], today = TODAY } = o
  const balances = accountBalances(accounts, txns, today)
  const all = [...planned, ...futureAsPlanned(txns, today, accounts)]
  const money = moneyToday({ accounts, balances, categories, txns, planned: all, rates: {}, today, bufferOverride: o.buffer === undefined ? P(500) : o.buffer, periodMode: 'income' })
  const tips = buildTips({ today, safe: money.safe, accounts, balances, txns, planned, categories, rates: {}, envelopes: money.envelopes, unassigned: money.unassigned })
  return { ...money, tips, tip: (kind: string) => tips.find((t) => t.kind === kind)?.text }
}

describe('late income', () => {
  const allowance = plan('Allowance', 'income', P(3000), -2, { repeat: 'weekly' })
  it('is not money yet, and the steps still add up', () => {
    const r = run({ accounts: [acct('cash', P(1000))], planned: [allowance] })
    expect([r.safe.dailyLimit, r.safe.days]).toEqual([P(100), 5]) // (1000 - 500) / 5
    expect(r.safe.parts.everyday - r.safe.parts.bills - r.safe.buffer).toBe(r.safe.parts.spendable)
    expect(r.tip('late')).toBe("Allowance (₱3,000) was due on Dec 21. It isn't counted until you mark it as received.")
  })
  it('also waits on the day it is due', () => {
    const r = run({ accounts: [acct('cash', P(1000))], planned: [plan('Salary', 'income', P(15000), 0, { repeat: 'monthly' })] })
    expect(r.safe.dailyLimit).toBe(P(16)) // (1000 - 500) / 31
    expect(r.tip('late')).toMatch(/^Salary \(₱15,000\) is due today\./)
  })
  it('counts once it is recorded', () => {
    const planned = [{ ...allowance, handled: [allowance.startDate] }]
    const r = run({ accounts: [acct('cash', P(1000))], planned, txns: [txn('a', 'income', P(3000), 0, { plannedId: 'Allowance' })] })
    expect(r.safe.dailyLimit).toBeGreaterThan(P(400))
    expect(r.tip('late')).toBeUndefined()
  })
})

describe('looking past the next income', () => {
  it('holds money for rent that the next income cannot cover', () => {
    const allowance = plan('allowance', 'income', P(1500), 3, { repeat: 'weekly' })
    const rent = plan('rent', 'expense', P(5000), 5, { repeat: 'monthly' })
    expect(run({ accounts: [acct('cash', P(3500))], planned: [allowance] }).safe.dailyLimit).toBeGreaterThan(0)
    expect(run({ accounts: [acct('cash', P(3500))], planned: [allowance, rent] }).safe.dailyLimit).toBe(0)
  })
  it('a small one-off income does not free all the money', () => {
    const { safe } = run({ accounts: [acct('cash', P(10000))], planned: [plan('gig', 'income', P(100), 1)] })
    expect(safe.dailyLimit).toBe(P(309)) // (10000 + 100 - 500) / 31
  })
  it('without planned income, money has to last the next 30 days', () => {
    const { safe } = run({ accounts: [acct('cash', P(10000))] })
    expect([safe.dailyLimit, safe.days]).toEqual([P(306), 31])
  })

  /** Records planned items on time and spends the whole limit every day. Returns the lowest balance. */
  function live(start: number, plans: Planned[], days: number): number {
    const accounts = [acct('cash', start)]
    const txns: Txn[] = []
    let planned = plans
    let low = start
    for (let i = 0; i < days; i++) {
      const day = addDays(TODAY, i)
      planned = planned.map((p) => {
        if (occurrences(p, day, day).length === 0) return p
        txns.push(txn(p.id + day, p.type, p.amount, i, { plannedId: p.id }))
        return { ...p, handled: [...p.handled, day] }
      })
      const { safe } = run({ accounts, txns, planned, today: day })
      if (safe.dailyLimit > 0) txns.push(txn(`s${i}`, 'expense', safe.dailyLimit, i, { categoryId: 'food' }))
      low = Math.min(low, accountBalances(accounts, txns, day).cash)
    }
    return low
  }
  it('spending the whole limit every day never uses up the buffer when bills can be paid', () => {
    const weekly = (amount: number, inDays: number) => plan('allowance', 'income', amount, inDays, { repeat: 'weekly' })
    const rent = (amount: number, inDays: number) => plan('rent', 'expense', amount, inDays, { repeat: 'monthly' })
    for (const inDays of [1, 3, 5, 7]) for (const due of [2, 8, 15, 23, 30]) {
      expect(live(P(6000), [weekly(P(3000), inDays), rent(P(5000), due)], 60), `income in ${inDays}, rent in ${due}`).toBeGreaterThanOrEqual(P(500))
    }
    expect(live(P(20000), [plan('salary', 'income', P(12000), 8, { repeat: 'semimonthly' }), rent(P(9000), 12)], 60)).toBeGreaterThanOrEqual(P(500))
    expect(live(P(10000), [], 60)).toBeGreaterThanOrEqual(P(500))
  })
})

describe('matching entries to plans', () => {
  const rent = plan('rent', 'expense', P(5000), 2, { categoryId: 'bills' })
  const entry = (amount: number) => findPlannedMatch([rent], { type: 'expense', amount, accountId: 'cash', categoryId: 'bills', date: TODAY })?.planned.id
  it('needs a similar amount', () => {
    expect([entry(P(50)), entry(P(3000)), entry(P(4800)), entry(P(5000)), entry(P(5600)), entry(P(9000))]).toEqual([undefined, undefined, 'rent', 'rent', 'rent', undefined])
  })
})

describe('averages with a short history', () => {
  it('divide by the days there are entries for', () => {
    for (const days of [14, 20, 30]) {
      expect(usualDaily(daily(days, P(200)), {}, TODAY)).toBe(P(200))
      expect(autoBuffer(daily(days, P(200)), [{ ...base, id: 'food', name: 'Food', group: 'need', icon: '' }], {}, TODAY)).toBe(P(1400))
    }
    expect(usualDaily(daily(13, P(200)), {}, TODAY)).toBeNull()
  })
})

describe('unpaid bills', () => {
  it('stay on the plan after two weeks', () => {
    for (const late of [-14, -15, -40]) expect(run({ planned: [plan('electricity', 'expense', P(2000), late)] }).safe.parts.spendable).toBe(P(2500))
  })
  it('a new plan with an old first date does not bring up months of history', () => {
    const p = plan('rent', 'expense', P(5000), -60, { repeat: 'weekly', createdAt: new Date(2026, 11, 23, 12).getTime() })
    expect(upcoming([p], TODAY, TODAY).every((o) => o.date >= addDays(TODAY, -14))).toBe(true)
  })
})

describe("changing a plan's dates", () => {
  const paid = plan('gym', 'expense', P(300), -14, { repeat: 'weekly', handled: [-14, -7, 0].map((d) => addDays(TODAY, d)) })
  const after = (p: Planned, change: Partial<Planned>) => {
    const next = { ...p, ...change }
    return upcoming([{ ...next, handled: rescheduled(p, next, TODAY) }], TODAY, addDays(TODAY, 10)).map((o) => o.date)
  }
  it('does not bring back paid ones, including the one just paid', () => {
    expect(after(paid, { startDate: addDays(TODAY, -13) })).toEqual([addDays(TODAY, 8)])
    expect(after(paid, { startDate: addDays(TODAY, -40), repeat: 'monthly' }).filter((d) => d < TODAY)).toEqual([])
  })
  it('keeps an unpaid one open', () => {
    expect(after({ ...paid, handled: paid.handled.slice(0, 1).concat(TODAY) }, { startDate: addDays(TODAY, -13) }).filter((d) => d < TODAY)).toHaveLength(1)
    const once = plan('fee', 'expense', P(300), -3)
    expect(after(once, { startDate: addDays(TODAY, -1) })).toEqual([addDays(TODAY, -1)])
    expect(after({ ...once, handled: [once.startDate] }, { startDate: addDays(TODAY, 4) })).toEqual([addDays(TODAY, 4)])
  })
  it('changing only the amount keeps everything as it was', () => {
    expect(rescheduled(paid, { ...paid }, TODAY)).toEqual(paid.handled)
  })
})

describe('shortages', () => {
  it('are reported when only envelope money is left to pay a bill', () => {
    const food: Category = { ...base, id: 'food', name: 'Food', group: 'need', icon: '', envelope: { openedAt: 1, openedOn: TODAY, added: { '2026-12': P(4000) } } }
    const r = run({ categories: [food], planned: [plan('allowance', 'income', P(3000), 5, { repeat: 'weekly' }), plan('rent', 'expense', P(2000), 2)] })
    expect(r.safe.dailyLimit).toBe(0)
    expect(r.tip('shortfall')).toBe('Money outside your envelopes will be ₱1,000 short on Fri, Dec 25. You could take some out of an envelope.')
  })
})

describe('forecast', () => {
  it('leaves out savings and expects everyday spending', () => {
    const accounts = [acct('cash', P(9000)), acct('piggy', P(28000), 'savings')]
    const planned = [plan('interest', 'income', P(50), 2, { accountId: 'piggy' }), plan('bill', 'expense', P(1000), 1)]
    const r = run({ accounts, planned, txns: [...daily(30, P(100)), txn('lunch', 'expense', P(40), 0)] })
    const days = r.outlook(4).days
    // 9000 - 30 × 100 - 40 = 5960 now, then ₱60 more today, ₱100 a day and the bill tomorrow.
    expect(days.map((d) => d.balance)).toEqual([P(5900), P(4800), P(4700), P(4600)])
    expect(days[2].items.map((o) => o.planned.id)).toEqual(['interest'])
  })
})

describe('moves dated in the future', () => {
  const accounts = [acct('cash', P(5000)), acct('piggy', P(9000), 'savings')]
  it('from savings do not add spendable money before their day', () => {
    const r = run({ accounts, txns: [txn('m', 'transfer', P(5000), 10, { accountId: 'piggy', toAccountId: 'cash' })] })
    expect([r.everyday, r.savings, r.safe.nextIncome]).toEqual([P(5000), P(9000), null])
    expect(r.outlook(12).days[11].balance - r.outlook(12).days[9].balance).toBe(P(5000) - 2 * r.safe.dailyLimit)
  })
  it('to savings are held back from the limit', () => {
    const r = run({ accounts, txns: [txn('m', 'transfer', P(2000), 10, { toAccountId: 'piggy' })] })
    expect([r.everyday, r.safe.parts.spendable]).toEqual([P(5000), P(2500)])
  })
})
