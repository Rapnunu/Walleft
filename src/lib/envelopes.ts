/**
 * Envelopes: money set aside for one purpose, such as bills, medical or transport.
 *
 * Every need or want category can be an envelope. What is left in it is never stored:
 * it is the money put in minus what was spent in that category since it was opened.
 * Money in envelopes stays in the person's real accounts, so
 *   everyday money = envelopes + money not set aside yet
 * Savings accounts are outside of this and are never counted.
 */
import type { Day } from './dates'
import { txnBase, type Rates } from './forecast'
import type { Account, Category, Envelope, Txn } from './types'

export interface EnvelopeStatus {
  category: Category
  /** What is left, in PHP minor units. Below zero when more was spent than put in. */
  left: number
  /** Put in this month (money taken out is subtracted). */
  addedThisMonth: number
}

/** Every envelope's balance, keyed by category id. */
export type EnvelopeBalances = Record<string, number>

export const monthOf = (day: Day): string => day.slice(0, 7)

export const canHoldMoney = (c: Category): boolean => !c.deleted && (c.group === 'need' || c.group === 'want')

/** Accounts whose money can be spent or put in envelopes. Savings never are. */
export function everydayAccounts(accounts: Account[]): Account[] {
  return accounts.filter((a) => a.type !== 'savings')
}

/** Entries that touch everyday money. Spending straight from savings leaves envelopes alone. */
export function everydayTxns(txns: Txn[], accounts: Account[]): Txn[] {
  const savings = new Set(accounts.filter((a) => a.type === 'savings').map((a) => a.id))
  return savings.size ? txns.filter((t) => !savings.has(t.accountId)) : txns
}

/**
 * Whether an expense came out of the envelope. Anything logged after the envelope was
 * opened counts, even when dated earlier, because that is when the balance dropped.
 */
export function drawsFrom(e: Envelope, t: Txn, today: Day): boolean {
  return !t.deleted && t.type === 'expense' && !t.adjustment && t.date <= today && (t.createdAt >= e.openedAt || t.date > e.openedOn)
}

/** `txns` must already be limited to everyday accounts. */
export function envelopeStatuses(categories: Category[], txns: Txn[], rates: Rates, today: Day): EnvelopeStatus[] {
  const open = categories.filter((c) => canHoldMoney(c) && c.envelope)
  if (open.length === 0) return []
  const spent = new Map<string, number>()
  const byId = new Map(open.map((c) => [c.id, c.envelope!]))
  for (const t of txns) {
    const e = t.categoryId ? byId.get(t.categoryId) : undefined
    if (e && drawsFrom(e, t, today)) spent.set(t.categoryId!, (spent.get(t.categoryId!) ?? 0) + txnBase(t, rates))
  }
  return open.map((category) => {
    const added = category.envelope!.added
    const total = Object.values(added).reduce((s, v) => s + v, 0)
    return { category, left: total - (spent.get(category.id) ?? 0), addedThisMonth: added[monthOf(today)] ?? 0 }
  })
}

export const balancesOf = (list: EnvelopeStatus[]): EnvelopeBalances => Object.fromEntries(list.map((e) => [e.category.id, e.left]))

/** Money sitting in envelopes. An overspent one holds nothing; it doesn't cancel out the others. */
export const heldIn = (balances: EnvelopeBalances): number => Object.values(balances).reduce((s, v) => s + Math.max(0, v), 0)

/** The category's envelope after putting money in (or taking it out, when negative). */
export function withAdded(c: Pick<Category, 'envelope'>, amount: number, today: Day, now = Date.now()): Envelope {
  const e = c.envelope ?? { openedAt: now, openedOn: today, added: {} }
  const m = monthOf(today)
  return { ...e, added: { ...e.added, [m]: (e.added[m] ?? 0) + amount } }
}

/** How much is still to be put in this month to reach the category's monthly budget. */
export function toGo(e: { category: Category; addedThisMonth: number }): number {
  return Math.max(0, (e.category.monthlyBudget ?? 0) - Math.max(0, e.addedThisMonth))
}
