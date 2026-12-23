import { describe, expect, it } from 'vitest'
import { buildDemo } from './demo'
import { DEFAULT_CATEGORIES } from '../db'
import { accountBalances, spendingMoney } from './forecast'
import { period, summarize } from './insights'
import { buildTips } from './tips'

describe('sample data', () => {
  const now = '2026-12-22'
  const d = buildDemo(now, DEFAULT_CATEGORIES)
  it('has accounts, plans and about ten weeks of entries', () => {
    expect(d.accounts.map((a) => a.name)).toEqual(['Cash', 'GCash', 'BPI', 'Savings', 'Payoneer'])
    expect(d.planned.length).toBeGreaterThanOrEqual(6)
    expect(d.txns.length).toBeGreaterThan(150)
    expect(d.txns.every((t) => t.date <= now)).toBe(true)
  })
  it('every entry points at a real account and category', () => {
    const acc = new Set(d.accounts.map((a) => a.id)), cat = new Set(d.categories.map((c) => c.id))
    for (const t of d.txns) {
      expect(acc.has(t.accountId)).toBe(true)
      if (t.toAccountId) expect(acc.has(t.toAccountId)).toBe(true)
      if (t.categoryId) expect(cat.has(t.categoryId)).toBe(true)
      expect(t.amount).toBeGreaterThan(0)
    }
  })
  it('ends with believable balances, none negative', () => {
    const b = accountBalances(d.accounts, d.txns, now)
    const by = Object.fromEntries(d.accounts.map((a) => [a.name, b[a.id]]))
    expect(Object.values(by).every((v) => v >= 0)).toBe(true)
    expect(by.Cash).toBe(64000)
    expect(by.GCash).toBe(138500)
    expect(by.BPI).toBe(425000)
    expect(by.Savings).toBe(2800000)
    expect(by.Payoneer).toBe(5000)
  })
  it('past planned items are marked handled', () => {
    const allowance = d.planned.find((p) => p.name === 'Weekly allowance')!
    expect(allowance.handled.length).toBeGreaterThanOrEqual(9)
    expect(allowance.handled.every((x) => x < now)).toBe(true)
  })
})

describe('safe to spend leaves savings accounts alone', () => {
  const now = '2026-12-22'
  const d = buildDemo(now, DEFAULT_CATEGORIES)
  const b = accountBalances(d.accounts, d.txns, now)
  it('does not count the savings balance', () => {
    const s = spendingMoney(d.accounts, b, { USD: 58.2 }, d.planned)
    const savings = d.accounts.find((a) => a.type === 'savings')!
    const all = d.accounts.reduce((m, a) => m + (a.currency === 'USD' ? Math.round(b[a.id] * 58.2) : b[a.id]), 0)
    expect(s.now).toBe(all - b[savings.id])
  })
  it('never counts savings, even when it is the only account', () => {
    const only = d.accounts.filter((a) => a.type === 'savings')
    expect(spendingMoney(only, b, {}, []).now).toBe(0)
  })
})

describe('dashboard counts money moved to savings', () => {
  const now = '2026-12-22'
  const d = buildDemo(now, DEFAULT_CATEGORIES)
  it('weekly savings transfers show up under Savings, not as spending', () => {
    const ids = new Set(d.accounts.filter((a) => a.type === 'savings').map((a) => a.id))
    const p = period('month', now)
    const s = summarize(d.txns, d.categories, { USD: 58.2 }, p, now, ids)
    const without = summarize(d.txns, d.categories, { USD: 58.2 }, p, now)
    expect(s.saved).toBeGreaterThan(0)
    expect(s.byGroup.savings).toBe(without.byGroup.savings + s.saved)
    expect(s.spent).toBe(without.spent)
  })
})

describe('repeating-expense tip', () => {
  it('does not call irregular fares a monthly bill', () => {
    const now = '2026-12-22'
    const d = buildDemo(now, DEFAULT_CATEGORIES)
    const b = accountBalances(d.accounts, d.txns, now)
    const safe = { dailyLimit: 250000, leftToday: 240000, spentToday: 10000, buffer: 179200, nextIncome: null, periodEnd: now, lowest: { balance: 900000, date: now } }
    const tips = buildTips({ today: now, safe: safe as never, accounts: d.accounts, balances: b, txns: d.txns, planned: d.planned, categories: d.categories, rates: { USD: 58.2 } })
    expect(tips.filter((t) => t.kind === 'recurring').map((t) => t.text)).toEqual([])
  })
})
