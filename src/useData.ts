import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from './db'
import { today as todayFn } from './lib/dates'
import { accountBalances, autoBuffer, futureAsPlanned, safeToSpend, spendingMoney, totalInBase, type Rates } from './lib/forecast'
import { DEFAULT_CATEGORIES } from './db'
import { buildTips } from './lib/tips'
import { DEFAULT_SETTINGS, type Settings } from './lib/types'

export function useSettings(): Settings | undefined {
  return useLiveQuery(async () => {
    const row = await db.meta.get('settings')
    return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) }
  })
}

const NONE: never[] = []

export function useData() {
  const accountsAll = useLiveQuery(() => db.accounts.toArray()) ?? NONE
  const categoriesAll = useLiveQuery(() => db.categories.toArray()) ?? NONE
  const txnsAll = useLiveQuery(() => db.txns.toArray()) ?? NONE
  const plannedAll = useLiveQuery(() => db.planned.toArray()) ?? NONE
  const fx = useLiveQuery(() => db.fx.toArray()) ?? NONE
  const settings = useSettings()
  const today = todayFn()

  return useMemo(() => {
    const accounts = accountsAll.filter((a) => !a.deleted).sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name))
    const rank = (name: string) => { const i = DEFAULT_CATEGORIES.findIndex((c) => c.name === name); return i < 0 ? 999 : i }
    const categories = categoriesAll.filter((c) => !c.deleted).sort((a, b) => a.createdAt - b.createdAt || rank(a.name) - rank(b.name))
    const txns = txnsAll.filter((t) => !t.deleted)
    const planned = plannedAll.filter((p) => !p.deleted)
    const plannedAndFuture = [...planned, ...futureAsPlanned(txns, today)]
    const rates: Rates = Object.fromEntries(fx.map((r) => [r.currency, r.rate]))
    const s = settings ?? DEFAULT_SETTINGS
    const balances = accountBalances(accounts, txns, today)
    const total = totalInBase(accounts, balances, rates)
    const buffer = s.bufferOverride ?? autoBuffer(txns, categories, rates, today)
    const spend = spendingMoney(accounts, balances, rates, plannedAndFuture)
    const safe = safeToSpend({ now: spend.now, txns, planned: spend.planned, rates, today, buffer, periodMode: s.periodMode })
    const tips = buildTips({ today, safe, accounts, balances, txns, planned, categories, rates })
    const missingRates = [...new Set(accounts.filter((a) => a.currency !== 'PHP' && !rates[a.currency]).map((a) => a.currency))]
    return { accounts, categories, txns, planned, plannedAndFuture, fx, rates, settings: s, balances, total, buffer, safe, tips, today, missingRates, ready: settings !== undefined }
  }, [accountsAll, categoriesAll, txnsAll, plannedAll, fx, settings, today])
}

export type Data = ReturnType<typeof useData>
