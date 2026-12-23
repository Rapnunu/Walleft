import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { db } from './db'
import { today as todayFn } from './lib/dates'
import { accountBalances, futureAsPlanned, moneyToday, totalInBase, type Rates } from './lib/forecast'
import { DEFAULT_CATEGORIES } from './db'
import { savingsAdvice } from './lib/savings'
import { buildTips } from './lib/tips'
import { DEFAULT_SETTINGS, type Settings } from './lib/types'

export function useSettings(): Settings | undefined {
  return useLiveQuery(async () => {
    const row = await db.meta.get('settings')
    return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) }
  })
}

const NONE: never[] = []

/** The current day. Moves on by itself when midnight passes or the app is opened again. */
function useToday(): string {
  const [day, setDay] = useState(() => todayFn())
  useEffect(() => {
    const check = () => setDay(todayFn())
    const timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
    }
  }, [])
  return day
}

export function useData() {
  const accountsAll = useLiveQuery(() => db.accounts.toArray()) ?? NONE
  const categoriesAll = useLiveQuery(() => db.categories.toArray()) ?? NONE
  const txnsAll = useLiveQuery(() => db.txns.toArray()) ?? NONE
  const plannedAll = useLiveQuery(() => db.planned.toArray()) ?? NONE
  const fx = useLiveQuery(() => db.fx.toArray()) ?? NONE
  const settings = useSettings()
  const today = useToday()

  return useMemo(() => {
    const accounts = accountsAll.filter((a) => !a.deleted).sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name))
    const rank = (name: string) => { const i = DEFAULT_CATEGORIES.findIndex((c) => c.name === name); return i < 0 ? 999 : i }
    const categories = categoriesAll.filter((c) => !c.deleted).sort((a, b) => a.createdAt - b.createdAt || rank(a.name) - rank(b.name))
    const txns = txnsAll.filter((t) => !t.deleted)
    const planned = plannedAll.filter((p) => !p.deleted)
    const plannedAndFuture = [...planned, ...futureAsPlanned(txns, today, accounts)]
    const rates: Rates = Object.fromEntries(fx.map((r) => [r.currency, r.rate]))
    const s = settings ?? DEFAULT_SETTINGS
    const balances = accountBalances(accounts, txns, today)
    const total = totalInBase(accounts, balances, rates)
    const money = moneyToday({ accounts, balances, categories, txns, planned: plannedAndFuture, rates, today, bufferOverride: s.bufferOverride, periodMode: s.periodMode })
    const advice = savingsAdvice(accounts, balances, txns, rates, today)
    const tips = buildTips({ today, safe: money.safe, accounts, balances, txns, planned, categories, rates, envelopes: money.envelopes, unassigned: money.unassigned })
    const missingRates = [...new Set(accounts.filter((a) => a.currency !== 'PHP' && !rates[a.currency]).map((a) => a.currency))]
    return { accounts, categories, txns, planned, plannedAndFuture, fx, rates, settings: s, balances, total, ...money, advice, tips, today, missingRates, ready: settings !== undefined }
  }, [accountsAll, categoriesAll, txnsAll, plannedAll, fx, settings, today])
}

export type Data = ReturnType<typeof useData>
