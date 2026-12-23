import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../db'
import { addDays } from './dates'
import { buildDemo } from './demo'
import { accountBalances } from './forecast'
import { savingsAdvice } from './savings'
import type { Account, Txn } from './types'

const P = (pesos: number) => pesos * 100
const TODAY = '2026-12-22'
const base = { createdAt: 0, updatedAt: 0 }
const acct = (id: string, opening: number, type: Account['type']): Account => ({ ...base, id, name: id, type, currency: 'PHP', openingBalance: opening })
const txn = (id: string, t: Partial<Txn>): Txn => ({ ...base, id, type: 'expense', amount: 0, currency: 'PHP', accountId: 'cash', date: TODAY, ...t })
const advise = (saved: number, txns: Txn[] = [], today = TODAY) => {
  const accounts = [acct('cash', P(100000), 'cash'), acct('piggy', saved, 'savings')]
  return savingsAdvice(accounts, accountBalances(accounts, txns, today), txns, {}, today)
}
/** ₱6,000 spent over the last 30 days, with enough history to trust it. */
const usual = [txn('old', { amount: 100, date: addDays(TODAY, -40) }), txn('rent', { amount: P(6000), date: addDays(TODAY, -5) })]

describe('how much of the savings to use', () => {
  it('recommends at most a tenth a month', () => {
    expect(advise(P(28000), usual)).toEqual({ limit: P(2800), used: 0, left: P(2800), cushion: P(6000) })
  })
  it('keeps a month of usual spending untouched', () => {
    expect(advise(P(6300), usual).left).toBe(P(300))
    expect(advise(P(5000), usual).left).toBe(0)
  })
  it('counts spending from savings and moves out of it, and the limit does not shrink as you use it', () => {
    const txns = [...usual, txn('a', { amount: P(500), accountId: 'piggy' }), txn('b', { type: 'transfer', amount: P(300), accountId: 'piggy', toAccountId: 'cash' })]
    expect(advise(P(28000), txns)).toMatchObject({ limit: P(2800), used: P(800), left: P(2000) })
  })
  it('never goes below zero when more was taken, and starts again next month', () => {
    const txns = [txn('a', { amount: P(5000), accountId: 'piggy' })]
    expect(advise(P(28000), txns).left).toBe(0)
    expect(advise(P(28000), txns, '2027-01-01')).toMatchObject({ limit: P(2300), used: 0, left: P(2300) })
  })
  it('ignores money moved in, moves between savings accounts and balance corrections', () => {
    const accounts = [acct('cash', P(5000), 'cash'), acct('piggy', P(10000), 'savings'), acct('fund', 0, 'savings')]
    const txns = [
      txn('in', { type: 'transfer', amount: P(1000), toAccountId: 'piggy' }),
      txn('between', { type: 'transfer', amount: P(2000), accountId: 'piggy', toAccountId: 'fund' }),
      txn('fix', { amount: P(1000), accountId: 'piggy', adjustment: true }),
    ]
    expect(savingsAdvice(accounts, accountBalances(accounts, txns, TODAY), txns, {}, TODAY)).toMatchObject({ used: 0, limit: P(1000) })
  })
  it('without savings there is nothing to use', () => {
    expect(advise(0, usual).left).toBe(0)
  })
  it('sample data gets a believable amount', () => {
    const d = buildDemo(TODAY, DEFAULT_CATEGORIES)
    const a = savingsAdvice(d.accounts, accountBalances(d.accounts, d.txns, TODAY), d.txns, { USD: 58.2 }, TODAY)
    expect(a.left).toBe(P(2800))
    expect(a.cushion).toBeGreaterThan(P(5000))
  })
})
