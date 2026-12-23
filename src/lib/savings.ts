/**
 * How much of the savings is reasonable to use. Savings never count toward the daily
 * limit, but people do need some of it at times, so Walleft recommends a cap:
 *   - at most a tenth of the savings in one month, and
 *   - always leave a month of usual spending (bills included) for emergencies.
 */
import { addDays, diffDays, type Day } from './dates'
import { totalInBase, txnBase, type Rates } from './forecast'
import type { Account, Txn } from './types'

export const MONTHLY_SHARE = 0.1

export interface SavingsAdvice {
  /** Most to use this month, before anything taken. */
  limit: number
  /** Already taken out this month. */
  used: number
  /** Still fine to use this month. */
  left: number
  /** A month of usual spending to keep, or null until there are two weeks of entries. */
  cushion: number | null
}

export function savingsAdvice(accounts: Account[], balances: Record<string, number>, txns: Txn[], rates: Rates, today: Day): SavingsAdvice {
  const savings = new Set(accounts.filter((a) => a.type === 'savings').map((a) => a.id))
  const balance = totalInBase(accounts.filter((a) => savings.has(a.id)), balances, rates)
  const month = today.slice(0, 7)
  const since = addDays(today, -30)
  let used = 0
  let spent = 0
  let history = false
  for (const t of txns) {
    if (t.deleted || t.adjustment || t.date > today) continue
    if (diffDays(today, t.date) >= 14) history = true
    if (t.type === 'expense' && t.date > since) spent += txnBase(t, rates)
    const leaves = t.type === 'expense' || (t.type === 'transfer' && !savings.has(t.toAccountId ?? ''))
    if (leaves && savings.has(t.accountId) && t.date.startsWith(month)) used += txnBase(t, rates)
  }
  const cushion = history && spent > 0 ? Math.ceil(spent / 100) * 100 : null
  // What was there before this month's withdrawals, so the limit doesn't shrink as it is used.
  const before = balance + used
  const limit = Math.max(0, Math.floor(Math.min(before * MONTHLY_SHARE, before - (cushion ?? 0)) / 100) * 100)
  return { limit, used, left: Math.max(0, limit - used), cushion }
}
