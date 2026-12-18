import { db } from '../db'
import { today } from './dates'
import type { FxRate } from './types'

// Free, no-key exchange-rate APIs. Rates are reference rates (updated daily or a few
// times a day), cached on the device so conversion works offline.
const FRANKFURTER = 'https://api.frankfurter.dev/v2/rates?base=PHP'
const ER_API = 'https://open.er-api.com/v6/latest/PHP'
const MIN_INTERVAL_MS = 6 * 60 * 60 * 1000 // fetch at most every 6 hours

/** Turn "foreign per 1 PHP" rates into "PHP per 1 foreign". */
function invert(perPhp: Record<string, number>, wanted: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const c of wanted) {
    const r = perPhp[c] ?? perPhp[c.toLowerCase()]
    if (typeof r === 'number' && r > 0) out[c] = 1 / r
  }
  return out
}

/** Accepts `{rates:{USD:0.017}}` or `[{quote:'USD', rate:0.017}]` shapes. */
export function parseRates(json: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (Array.isArray(json)) {
    for (const row of json as Record<string, unknown>[]) {
      const q = String(row.quote ?? row.currency ?? '').toUpperCase()
      if (q && typeof row.rate === 'number') out[q] = row.rate
    }
    return out
  }
  if (json && typeof json === 'object') {
    const rates = (json as { rates?: unknown }).rates
    if (Array.isArray(rates)) return parseRates(rates)
    if (rates && typeof rates === 'object') {
      for (const [k, v] of Object.entries(rates as Record<string, unknown>)) if (typeof v === 'number') out[k.toUpperCase()] = v
    }
  }
  return out
}

async function fetchJson(url: string): Promise<unknown> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

let lastAttempt = 0

/** Refresh cached rates for the given currencies. Never throws; keeps manual rates. */
export async function refreshRates(currencies: string[], force = false): Promise<'updated' | 'skipped' | 'offline'> {
  const wanted = [...new Set(currencies.filter((c) => c !== 'PHP'))]
  if (wanted.length === 0) return 'skipped'
  if (!force && Date.now() - lastAttempt < MIN_INTERVAL_MS) return 'skipped'
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  lastAttempt = Date.now()
  const sources: [FxRate['source'], string][] = [['frankfurter', FRANKFURTER], ['er-api', ER_API]]
  for (const [source, url] of sources) {
    try {
      const rates = invert(parseRates(await fetchJson(url)), wanted)
      if (Object.keys(rates).length === 0) continue
      const existing = await db.fx.bulkGet(Object.keys(rates))
      const rows: FxRate[] = []
      Object.entries(rates).forEach(([currency, rate], i) => {
        if (existing[i]?.source === 'manual') return // the user's own rate wins
        rows.push({ currency, rate, date: today(), source })
      })
      await db.fx.bulkPut(rows)
      return 'updated'
    } catch {
      // try the next source
    }
  }
  return 'offline'
}
