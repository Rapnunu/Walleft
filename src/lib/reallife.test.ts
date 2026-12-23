// @vitest-environment node
// Real-life situations, from what a person records to the limit they see.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, stamp } from '../db'
import { addTxn, deleteTxn, markDone, moveMoney, updateTxn } from '../actions'
import { addDays } from './dates'
import { accountBalances, futureAsPlanned, moneyToday, usualDaily } from './forecast'
import { recentEntries } from './recent'
import { explainsDifference, findPlannedGuess, nextPayday, upcoming } from './schedule'
import { buildTips } from './tips'
import type { Account, Category, Planned, Txn } from './types'

const P = (pesos: number) => pesos * 100
const TODAY = '2026-12-23'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) })
  db.close(); await db.delete(); await db.open()
})
afterEach(() => { vi.useRealTimers() })

const account = async (name: string, pesos: number, type: Account['type'] = 'cash') => {
  await db.accounts.add({ ...stamp({ name, type, currency: 'PHP', openingBalance: P(pesos) }), id: name } as Account)
}
const plan = async (name: string, type: Planned['type'], pesos: number, inDays: number, p: Partial<Planned> = {}) => {
  const row = { ...stamp({ name, type, amount: P(pesos), currency: 'PHP', accountId: 'cash', categoryId: type === 'income' ? 'salary' : 'bills', startDate: addDays(TODAY, inDays), repeat: 'none', certainty: 'sure', handled: [] }), id: name, ...p } as Planned
  await db.planned.add(row)
  return row
}
const envelope = async (id: string, pesos: number) => {
  await db.categories.add({ ...stamp({ name: id, group: 'need', icon: '', envelope: { openedAt: 0, openedOn: TODAY, added: { '2026-12': P(pesos) } } }), id } as Category)
}
const entry = (type: 'income' | 'expense', pesos: number, categoryId?: string, t: Partial<Txn> = {}) => ({ date: TODAY, type, amount: P(pesos), currency: 'PHP', accountId: 'cash', categoryId, ...t })

async function see() {
  const [accounts, categories, all, plans] = await Promise.all([db.accounts.toArray(), db.categories.toArray(), db.txns.toArray(), db.planned.toArray()])
  const txns = all.filter((t) => !t.deleted), planned = plans.filter((p) => !p.deleted)
  const balances = accountBalances(accounts, txns, TODAY)
  const money = moneyToday({ accounts, balances, categories, txns, planned: [...planned, ...futureAsPlanned(txns, TODAY, accounts)], rates: {}, today: TODAY, bufferOverride: P(500), periodMode: 'income' })
  const tips = buildTips({ today: TODAY, safe: money.safe, accounts, balances, txns, planned, categories, rates: {}, envelopes: money.envelopes, unassigned: money.unassigned })
  return { ...money, limit: money.safe.dailyLimit, txns, planned, tip: (k: string) => tips.find((t) => t.kind === k), open: upcoming(planned, TODAY, addDays(TODAY, 30)).map((o) => [o.planned.name, o.planned.amount]) }
}

describe('only half the salary arrives', () => {
  it('the other half stays visible but is not counted until it comes', async () => {
    await account('cash', 2000)
    const salary = await plan('Salary', 'income', 15000, 0)
    await markDone({ planned: salary, date: TODAY, overdue: false }, P(7500), { keepRest: true })
    const s = await see()
    expect([s.everyday, s.safe.parts.spendable]).toEqual([P(9500), P(9000)])
    expect(s.open).toEqual([['Salary (rest)', P(7500)]])
    expect(s.tip('late')?.text).toMatch(/^Salary \(rest\) \(₱7,500\) is due today/)
  })
  it('logging it by hand a day early does not leave the full salary expected', async () => {
    await account('cash', 2000)
    const salary = await plan('Salary', 'income', 15000, 1)
    await plan('Rent', 'expense', 9000, 3)
    const half = entry('income', 7500, 'salary')
    const guess = findPlannedGuess([salary], half, TODAY)!
    expect(guess.planned.name).toBe('Salary')
    await addTxn(half, { ...guess, keepRest: true })
    const s = await see()
    expect(s.open).toEqual([['Salary (rest)', P(7500)], ['Rent', P(9000)]])
    expect(s.limit).toBe(0) // 9500 - 9000 rent leaves only the buffer
  })
  it('undoing or correcting the entry keeps the plan right', async () => {
    await account('cash', 2000)
    const salary = await plan('Salary', 'income', 15000, 0)
    const { undo } = await markDone({ planned: salary, date: TODAY, overdue: false }, P(7500), { keepRest: true })
    const [t] = (await see()).txns
    await updateTxn(t.id, { amount: P(10000) })
    expect((await see()).open).toEqual([['Salary (rest)', P(5000)]])
    const back = await deleteTxn(t)
    expect((await see()).open).toEqual([['Salary', P(15000)]])
    await back()
    expect([(await see()).open, (await see()).everyday]).toEqual([[['Salary (rest)', P(5000)]], P(12000)])
    await undo()
    expect([(await see()).open, (await see()).everyday]).toEqual([[['Salary', P(15000)]], P(2000)])
  })
})

describe('two bills on the same day', () => {
  it('both are held back, and the account is checked for both together', async () => {
    await account('cash', 5000); await account('gcash', 1500, 'ewallet')
    await plan('Water', 'expense', 1000, 1, { accountId: 'gcash' }); await plan('Electric', 'expense', 1200, 1, { accountId: 'gcash' })
    const s = await see()
    expect(s.safe.parts.bills).toBe(P(2200))
    expect(s.tip('bill-short')).toMatchObject({ text: 'Electric and Water (₱2,200) are due by tomorrow, but gcash has ₱1,500.', actionLabel: 'Move ₱700 from cash' })
  })
  it('paying one takes off that one, not the other', async () => {
    await account('cash', 5000)
    await plan('Water', 'expense', 1000, 0); await plan('Electric', 'expense', 1200, 0)
    expect((await addTxn(entry('expense', 1200, 'bills'))).matched).toBe('Electric')
    expect((await see()).open).toEqual([['Water', P(1000)]])
  })
})

describe('an expense is bigger than its envelope', () => {
  it('only the extra comes from free money, and covering it from another envelope gives it back', async () => {
    await account('cash', 5000); await envelope('food', 300); await envelope('medical', 1000)
    await addTxn(entry('expense', 500, 'food'))
    let s = await see()
    expect([s.safe.spentToday, s.unassigned, s.safe.parts.envelopes]).toEqual([P(200), P(3500), P(1000)])
    await moveMoney('medical', 'food', P(200))
    s = await see()
    expect([s.safe.spentToday, s.unassigned, s.envelopes.map((e) => e.left)]).toEqual([0, P(3700), [0, P(800)]])
  })
  it('says so when no free money is left to cover it', async () => {
    await account('cash', 1300); await envelope('food', 300); await envelope('medical', 1000)
    await addTxn(entry('expense', 500, 'food'))
    const s = await see()
    expect(s.limit).toBe(0)
    expect(s.tip('envelope')?.text).toMatch(/hold ₱200 more than you have/)
  })
})

describe('no income planned', () => {
  it('spreads what is left after bills over the next 30 days', async () => {
    await account('cash', 9000); await plan('Rent', 'expense', 3000, 10)
    expect([(await see()).limit, (await see()).safe.days]).toEqual([P(177), 31]) // (9000 - 3000 - 500) / 31
  })
  it('stops at zero and names the day when bills cannot be paid', async () => {
    await account('cash', 2000); await plan('Rent', 'expense', 3000, 10)
    expect((await see()).limit).toBe(0)
    expect((await see()).tip('shortfall')?.text).toBe("You'll be ₱1,000 short on Jan 2.")
  })
})

describe('the real balance is different', () => {
  it('because a planned bill was paid: it is not held back a second time', async () => {
    await account('cash', 9000); await plan('Rent', 'expense', 5000, -1); await plan('Allowance', 'income', 3000, 5, { repeat: 'weekly' })
    const [rent] = explainsDifference((await see()).planned, 'expense', 'cash', P(5000), TODAY)
    await addTxn(entry('expense', 5000), rent)
    const s = await see()
    expect([s.everyday, s.limit, s.tip('shortfall')]).toEqual([P(4000), P(480), undefined])
  })
  it('because salary came early: it is not expected again', async () => {
    await account('cash', 1000); await plan('Salary', 'income', 15000, 2)
    const [salary] = explainsDifference((await see()).planned, 'income', 'cash', P(15000), TODAY)
    await addTxn(entry('income', 15000), salary)
    expect([(await see()).open, (await see()).limit]).toEqual([[], P(500)])
  })
  it('spending that was not logged counts toward the usual day but not against today', async () => {
    await account('cash', 9000)
    await addTxn(entry('expense', 100, 'food', { date: addDays(TODAY, -20) }), null)
    await addTxn(entry('expense', 700, undefined, { date: addDays(TODAY, -1) }), null)
    const s = await see()
    expect([s.safe.spentToday, usualDaily(s.txns, {}, TODAY)]).toEqual([0, P(40)]) // 800 / 20 days
  })
})

describe('adding again', () => {
  it('offers what is repeated most, with the latest amount, and never bills', async () => {
    await account('cash', 5000)
    for (const [note, pesos, ago] of [['Jeep', 13, 3], ['Lunch', 90, 2], ['jeep ', 15, 1], ['Shirt', 400, 1]] as const) await addTxn(entry('expense', pesos, 'food', { note, date: addDays(TODAY, -ago) }), null)
    await addTxn(entry('expense', 5000, 'bills', { note: 'Rent', plannedId: 'r' }), null)
    expect(recentEntries((await see()).txns, 'expense', TODAY).map((t) => [t.note, t.amount])).toEqual([['jeep ', P(15)], ['Shirt', P(400)], ['Lunch', P(90)]])
  })
})

describe('correcting an entry that was taken for a planned bill', () => {
  it('puts the bill back when the entry was for something else', async () => {
    await account('cash', 5000); await plan('Electric', 'expense', 1200, 1)
    expect((await addTxn(entry('expense', 1150, 'bills'))).matched).toBe('Electric')
    const [t] = (await see()).txns
    expect(await updateTxn(t.id, { categoryId: 'food', amount: P(80) })).toEqual({ unlinked: 'Electric' })
    const s = await see()
    expect([s.open, s.safe.spentToday, s.safe.parts.bills]).toEqual([[['Electric', P(1200)]], P(80), P(1200)])
  })
  it('keeps the bill paid when only the amount or note changes', async () => {
    await account('cash', 5000); await plan('Electric', 'expense', 1200, 1)
    await addTxn(entry('expense', 1150, 'bills'))
    const [t] = (await see()).txns
    expect(await updateTxn(t.id, { categoryId: 'bills', type: 'expense', amount: P(1300), note: 'Meralco' })).toEqual({ unlinked: null })
    expect((await see()).open).toEqual([])
  })
})

it('pay on the 15th and 30th starts on the first of those days', () => {
  expect(['2026-12-15', '2026-12-16', '2026-12-31', '2027-02-20'].map(nextPayday)).toEqual(['2026-12-15', '2026-12-30', '2027-01-15', '2027-02-28'])
})
