/**
 * Sample data mode. Uses its own on-device database ('wallet-demo'), so real
 * entries are never touched, and account sync is switched off while it is on.
 */
import Dexie from 'dexie'
import { addDays, parts, today, weekday, type Day } from './dates'
import { occurrences } from './schedule'
import type { Account, Category, Planned, Txn } from './types'

export const DEMO_FLAG = 'wallet:demo'
export const DEMO_DB = 'wallet-demo'
export const isDemo = (): boolean => { try { return localStorage.getItem(DEMO_FLAG) === '1' } catch { return false } }

export async function startDemo(): Promise<void> {
  await Dexie.delete(DEMO_DB)
  localStorage.setItem(DEMO_FLAG, '1')
  location.assign('/')
}

export async function exitDemo(): Promise<void> {
  localStorage.removeItem(DEMO_FLAG)
  await Dexie.delete(DEMO_DB).catch(() => {})
  location.assign('/')
}

// Small seeded random generator, so the sample looks the same every time.
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
}

const peso = (n: number) => Math.round(n * 100)

export interface DemoData { accounts: Account[]; categories: Category[]; txns: Txn[]; planned: Planned[] }

/**
 * A made-up intern: weekly allowance, a monthly internship stipend and a small
 * virtual-assistant gig paid in dollars. About 10 weeks of everyday spending.
 */
export function buildDemo(now: Day = today(), defaults: { name: string; group: Category['group'] }[]): DemoData {
  const r = rng(20261222)
  const t = Date.now()
  let n = 0
  const row = () => ({ id: crypto.randomUUID(), createdAt: t + n, updatedAt: t + n++ })
  const budgets: Record<string, number> = { Food: 4500, 'Eating out': 1500, Fun: 800, Shopping: 1200, Transport: 1600 }
  const categories: Category[] = defaults.map((c) => ({ ...row(), name: c.name, group: c.group, icon: '', ...(budgets[c.name] ? { monthlyBudget: peso(budgets[c.name]) } : {}) }))
  const cat = (name: string) => categories.find((c) => c.name === name)!.id

  const acc = (name: string, type: Account['type'], currency = 'PHP'): Account => ({ ...row(), name, type, currency, openingBalance: 0 })
  const cash = acc('Cash', 'cash'), gcash = acc('GCash', 'ewallet'), bank = acc('BPI', 'bank'), savings = acc('Savings', 'savings'), usd = acc('Payoneer', 'ewallet', 'USD')
  const accounts = [cash, gcash, bank, savings, usd]
  const USD_RATE = 58.2

  const start = addDays(now, -70)
  const lastMonday = addDays(now, -((weekday(now) + 6) % 7))
  const firstMonday = addDays(lastMonday, -7 * 10)
  const [y, m] = parts(start)
  const monthStart = (d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const plan = (p: Omit<Planned, 'id' | 'createdAt' | 'updatedAt' | 'handled'>): Planned => ({ ...row(), handled: [], ...p })
  const planned: Planned[] = [
    plan({ name: 'Weekly allowance', type: 'income', amount: peso(1500), currency: 'PHP', accountId: gcash.id, categoryId: cat('Allowance'), startDate: firstMonday, repeat: 'weekly', certainty: 'sure' }),
    plan({ name: 'Internship stipend', type: 'income', amount: peso(4000), currency: 'PHP', accountId: bank.id, categoryId: cat('Salary'), startDate: monthStart(15), repeat: 'monthly', certainty: 'sure' }),
    plan({ name: 'VA client (Sarah)', type: 'income', amount: 15000, currency: 'USD', accountId: usd.id, categoryId: cat('Client pay'), startDate: addDays(firstMonday, 4), repeat: 'biweekly', certainty: 'likely' }),
    plan({ name: 'Boarding house rent', type: 'expense', amount: peso(3500), currency: 'PHP', accountId: bank.id, categoryId: cat('Bills'), startDate: monthStart(5), repeat: 'monthly', certainty: 'sure' }),
    plan({ name: 'Globe load', type: 'expense', amount: peso(299), currency: 'PHP', accountId: gcash.id, categoryId: cat('Load & internet'), startDate: monthStart(20), repeat: 'monthly', certainty: 'sure' }),
    plan({ name: 'Spotify', type: 'expense', amount: peso(149), currency: 'PHP', accountId: gcash.id, categoryId: cat('Fun'), startDate: monthStart(9), repeat: 'monthly', certainty: 'sure' }),
    plan({ name: 'Org shirt', type: 'expense', amount: peso(450), currency: 'PHP', accountId: cash.id, categoryId: cat('School'), startDate: addDays(now, 6), repeat: 'none', certainty: 'maybe' }),
  ]

  const txns: Txn[] = []
  const add = (x: Omit<Txn, 'id' | 'createdAt' | 'updatedAt' | 'currency'> & { currency?: string }) =>
    txns.push({ ...row(), currency: 'PHP', ...x } as Txn)

  // Planned items that already happened were recorded (a couple were skipped).
  for (const p of planned) {
    for (const d of occurrences(p, start, addDays(now, -1))) {
      p.handled.push(d)
      if (p.repeat === 'biweekly' && r() < 0.2) continue // client skipped a payout
      add({ date: d, type: p.type, amount: p.amount, currency: p.currency, accountId: p.accountId, categoryId: p.categoryId, plannedId: p.id, plannedDate: d, note: p.name, ...(p.currency === 'USD' ? { fxRateToPhp: USD_RATE } : {}) })
    }
  }

  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const between = (a: number, b: number) => Math.round(a + r() * (b - a))
  for (let d = start; d <= now; d = addDays(d, 1)) {
    const wd = weekday(d)
    const weekend = wd === 0 || wd === 6
    const todayOnly = d === now
    // Food most days
    if (!todayOnly || r() < 0.7) add({ date: d, type: 'expense', amount: peso(between(55, 140)), accountId: r() < 0.6 ? cash.id : gcash.id, categoryId: cat('Food'), note: pick(['Lunch at the canteen', 'Carinderia', 'Breakfast', 'Rice and ulam', 'Merienda']) })
    if (!weekend && !todayOnly) add({ date: d, type: 'expense', amount: peso(pick([26, 30, 34, 52, 60])), accountId: r() < 0.7 ? cash.id : gcash.id, categoryId: cat('Transport'), note: pick(['Jeep', 'MRT', 'Jeep and tricycle', 'Bus']) })
    if (weekend && r() < 0.55) add({ date: d, type: 'expense', amount: peso(between(150, 420)), accountId: gcash.id, categoryId: cat('Eating out'), note: pick(['Jollibee with friends', 'Milk tea', 'Samgyup', 'Mang Inasal', 'Coffee']) })
    if (r() < 0.06) add({ date: d, type: 'expense', amount: peso(between(199, 650)), accountId: gcash.id, categoryId: cat('Shopping'), note: pick(['Shopee order', 'Lazada', 'Shirt from the mall']) })
    if (r() < 0.05) add({ date: d, type: 'expense', amount: peso(between(120, 350)), accountId: cash.id, categoryId: cat('Fun'), note: pick(['Movie', 'Arcade', 'Steam game']) })
    if (r() < 0.05) add({ date: d, type: 'expense', amount: peso(between(40, 180)), accountId: cash.id, categoryId: cat('School'), note: pick(['Printing', 'Photocopy', 'Notebook']) })
    // Weekly habits
    if (wd === 2 && !todayOnly) add({ date: d, type: 'transfer', amount: peso(500), accountId: gcash.id, toAccountId: cash.id, note: 'Cash out' })
    if (wd === 1 && !todayOnly) add({ date: d, type: 'transfer', amount: peso(300), accountId: gcash.id, toAccountId: savings.id, note: 'Weekly savings' })
  }
  add({ date: addDays(now, -33), type: 'expense', amount: peso(380), accountId: cash.id, categoryId: cat('Medical'), note: 'Clinic check-up' })
  add({ date: addDays(now, -20), type: 'transfer', amount: peso(1500), accountId: bank.id, toAccountId: gcash.id, note: 'Cash in to GCash' })
  add({ date: addDays(now, -12), type: 'transfer', amount: 40000, toAmount: peso(400 * USD_RATE), accountId: usd.id, toAccountId: bank.id, note: 'Withdraw to BPI' })
  add({ date: addDays(now, -11), type: 'transfer', amount: peso(22620), accountId: bank.id, toAccountId: savings.id, note: 'Save most of the VA pay' })

  // Money already set aside for the month. Opened after the entries above, so only new spending draws from it.
  const aside: Record<string, number> = { Bills: 3500, Medical: 500, Transport: 400, Food: 1200, 'Load & internet': 300 }
  for (const c of categories) {
    if (aside[c.name]) c.envelope = { openedAt: t + n, openedOn: now, added: { [now.slice(0, 7)]: peso(aside[c.name]) } }
  }

  // Pick opening balances so today's balances look like a real intern's.
  const target: Record<string, number> = { [cash.id]: peso(640), [gcash.id]: peso(1385), [bank.id]: peso(4250), [savings.id]: peso(28000), [usd.id]: 5000 }
  for (const a of accounts) {
    let net = 0
    for (const x of txns) {
      if (x.accountId === a.id) net += x.type === 'income' ? x.amount : -x.amount
      if (x.type === 'transfer' && x.toAccountId === a.id) net += x.toAmount ?? x.amount
    }
    a.openingBalance = Math.max(0, target[a.id] - net)
  }
  return { accounts, categories, txns, planned }
}
