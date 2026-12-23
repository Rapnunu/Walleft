import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../db'
import { addDays } from './dates'
import { buildDemo } from './demo'
import { envelopeStatuses, toGo, withAdded } from './envelopes'
import { accountBalances, moneyToday } from './forecast'
import { buildTips } from './tips'
import type { Account, Category, Planned, Txn } from './types'

const P = (pesos: number) => pesos * 100
const TODAY = '2026-12-22'
const OPENED = 1000 // when envelopes were opened; entries logged later have a higher createdAt
const base = { createdAt: 0, updatedAt: 0 }
const acct = (id: string, opening: number, type: Account['type'] = 'cash'): Account => ({ ...base, id, name: id, type, currency: 'PHP', openingBalance: opening })
const cat = (id: string, put?: number, group: Category['group'] = 'need'): Category => ({
  ...base, id, name: id, group, icon: '', ...(put !== undefined ? { envelope: { openedAt: OPENED, openedOn: TODAY, added: { '2026-12': put } } } : {}),
})
const spend = (id: string, categoryId: string, amount: number, t: Partial<Txn> = {}): Txn => ({ ...base, createdAt: OPENED + 1, id, type: 'expense', amount, currency: 'PHP', accountId: 'cash', date: TODAY, categoryId, ...t })
const plan = (p: Partial<Planned> & Pick<Planned, 'id' | 'type' | 'amount' | 'startDate'>): Planned => ({ ...base, name: p.id, currency: 'PHP', accountId: 'cash', repeat: 'none', certainty: 'sure', handled: [], ...p })
const allowance = plan({ id: 'allowance', type: 'income', amount: P(7000), startDate: addDays(TODAY, 5), repeat: 'weekly' })

function run(o: { accounts?: Account[]; categories?: Category[]; txns?: Txn[]; planned?: Planned[]; buffer?: number | null }) {
  const accounts = o.accounts ?? [acct('cash', P(5000))], txns = o.txns ?? [], categories = o.categories ?? [], planned = o.planned ?? [allowance]
  const balances = accountBalances(accounts, txns, TODAY)
  const money = moneyToday({ accounts, balances, categories, txns, planned, rates: {}, today: TODAY, bufferOverride: o.buffer === undefined ? 0 : o.buffer, periodMode: 'income' })
  return { ...money, tips: buildTips({ today: TODAY, safe: money.safe, accounts, balances, txns, planned, categories, rates: {}, envelopes: money.envelopes, unassigned: money.unassigned }) }
}
const left = (r: ReturnType<typeof run>) => Object.fromEntries(r.envelopes.map((e) => [e.category.id, e.left]))

describe('what is left in an envelope', () => {
  it('drops as you spend in its category', () => {
    expect(left(run({ categories: [cat('medical', P(500))], txns: [spend('a', 'medical', P(120))] }))).toEqual({ medical: P(380) })
  })
  it('ignores spending logged before it was opened, but counts late entries for earlier days', () => {
    const txns = [spend('old', 'food', P(100), { createdAt: OPENED - 1 }), spend('late', 'food', P(30), { date: addDays(TODAY, -1) })]
    expect(left(run({ categories: [cat('food', P(500))], txns }))).toEqual({ food: P(470) })
  })
  it('counts a future entry only once its day comes, even if logged before opening', () => {
    const c = [cat('food', P(500))], t = [spend('f', 'food', P(50), { createdAt: 1, date: addDays(TODAY, 2) })]
    expect(envelopeStatuses(c, t, {}, TODAY)[0].left).toBe(P(500))
    expect(envelopeStatuses(c, t, {}, addDays(TODAY, 2))[0].left).toBe(P(450))
  })
  it('keeps money from last month and tracks what was added this month', () => {
    const c = cat('food', P(300))
    c.monthlyBudget = P(1000)
    const next = { ...c, envelope: withAdded(c, P(400), '2027-01-05') }
    const [e] = envelopeStatuses([next], [], {}, '2027-01-05')
    expect([e.left, e.addedThisMonth, toGo(e)]).toEqual([P(700), P(400), P(600)])
  })
  it('income and savings categories cannot be envelopes', () => {
    expect(run({ categories: [cat('salary', P(100), 'income'), cat('savings', P(100), 'savings')] }).envelopes).toEqual([])
  })
  it('gives the money back when its category is deleted', () => {
    expect(run({ categories: [{ ...cat('food', P(500)), deleted: true }] }).unassigned).toBe(P(5000))
  })
})

describe('daily limit with envelopes', () => {
  it('leaves envelope money out', () => {
    expect(run({}).safe.dailyLimit).toBe(P(1000)) // 5000 / 5
    const r = run({ categories: [cat('medical', P(1500))] })
    expect(r.safe.dailyLimit).toBe(P(700)) // (5000 - 1500) / 5
    expect([r.unassigned, r.inEnvelopes]).toEqual([P(3500), P(1500)])
  })
  it('spending from an envelope does not touch it', () => {
    const { safe } = run({ categories: [cat('medical', P(1500))], txns: [spend('a', 'medical', P(400))] })
    expect([safe.dailyLimit, safe.spentToday, safe.leftToday, safe.spentFromEnvelopes]).toEqual([P(700), 0, P(700), P(400)])
  })
  it('spending past an envelope takes only the rest from free money', () => {
    const r = run({ categories: [cat('medical', P(300))], txns: [spend('a', 'medical', P(400))] })
    expect([r.safe.dailyLimit, r.safe.spentToday, r.unassigned]).toEqual([P(940), P(100), P(4600)]) // (5000 - 300) / 5
    expect(r.tips.find((t) => t.kind === 'envelope')!.text).toBe('You spent ₱100 more than your medical envelope had. Move money in to cover it.')
  })
  it('does not take a planned bill off twice when its envelope covers it', () => {
    const rent = plan({ id: 'rent', type: 'expense', amount: P(2000), startDate: addDays(TODAY, 2), categoryId: 'bills' })
    expect(run({ planned: [allowance, rent] }).safe.dailyLimit).toBe(P(600))
    expect(run({ planned: [allowance, rent], categories: [cat('bills', P(2000))] }).safe.dailyLimit).toBe(P(600))
    // Partly covered: 1200 in the envelope, the other 800 from free money.
    const part = run({ planned: [allowance, rent], categories: [cat('bills', P(1200))] }).safe
    expect([part.dailyLimit, part.parts.bills]).toEqual([P(600), P(800)])
  })
  it('paying the planned bill empties the envelope and keeps the limit', () => {
    const txns = [spend('r', 'bills', P(2000), { plannedId: 'rent' })]
    const r = run({ categories: [cat('bills', P(2000))], txns })
    expect([left(r).bills, r.safe.dailyLimit]).toEqual([0, P(600)])
  })
  it('warns when envelopes hold more than there is', () => {
    const r = run({ accounts: [acct('cash', P(1000))], categories: [cat('bills', P(1500))] })
    expect(r.safe.dailyLimit).toBe(0)
    expect(r.unassigned).toBe(-P(500))
    expect(r.tips.find((t) => t.kind === 'envelope')!.text).toMatch(/hold ₱500 more than you have/)
  })
  it('the breakdown adds up', () => {
    const rent = plan({ id: 'rent', type: 'expense', amount: P(700), startDate: addDays(TODAY, 2) })
    const { safe } = run({ planned: [allowance, rent], categories: [cat('food', P(1000))], txns: [spend('x', 'fun', P(50)), spend('y', 'food', P(80))], buffer: P(500) })
    const p = safe.parts
    expect(p.everyday - p.envelopes - p.bills - safe.buffer).toBe(p.spendable)
  })
})

describe('savings are protected', () => {
  it('never count, and spending from them leaves the limit and envelopes alone', () => {
    const accounts = [acct('cash', P(5000)), acct('piggy', P(28000), 'savings')]
    const r = run({ accounts, categories: [cat('medical', P(500))], txns: [spend('s', 'medical', P(300), { accountId: 'piggy' })] })
    expect([r.savings, r.everyday, left(r).medical, r.safe.spentToday, r.safe.dailyLimit]).toEqual([P(27700), P(5000), P(500), 0, P(900)])
  })
  it('a short bill never suggests taking money from savings', () => {
    const accounts = [acct('cash', P(100)), acct('piggy', P(28000), 'savings')]
    const bill = plan({ id: 'load', type: 'expense', amount: P(300), startDate: addDays(TODAY, 1) })
    expect(run({ accounts, planned: [bill] }).tips.find((t) => t.kind === 'bill-short')!.action).toEqual({ kind: 'plan' })
  })
})

describe('a close payday', () => {
  it('holds the limit near usual spending and says what will be left', () => {
    // ₱200 a day for the last 30 days, ₱5,000 free, payday in 2 days.
    const txns = Array.from({ length: 30 }, (_, i) => spend(`d${i}`, 'food', P(200), { date: addDays(TODAY, -i - 1), createdAt: 0 }))
    const { safe } = run({ accounts: [acct('cash', P(11000))], txns, planned: [{ ...allowance, startDate: addDays(TODAY, 2) }] })
    expect([safe.parts.spendable, safe.dailyLimit, safe.capped, safe.extra]).toEqual([P(5000), P(300), true, P(4400)])
  })
  it('the sample data no longer says to spend thousands in a day', () => {
    for (const day of ['2026-12-22', '2026-12-23', '2026-12-24', '2027-01-04', '2027-01-14']) {
      const d = buildDemo(day, DEFAULT_CATEGORIES)
      const rates = { USD: 58.2 }
      const r = moneyToday({ ...d, balances: accountBalances(d.accounts, d.txns, day), rates, today: day, bufferOverride: null, periodMode: 'income' })
      expect(r.envelopes).toHaveLength(5)
      expect(r.unassigned).toBeGreaterThan(0)
      expect(r.safe.dailyLimit).toBeGreaterThan(P(100))
      expect(r.safe.dailyLimit).toBeLessThan(P(700))
    }
  })
})
