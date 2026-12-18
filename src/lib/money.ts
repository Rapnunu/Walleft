// Amounts are stored as integer minor units (centavos for PHP, cents for USD).

export const BASE = 'PHP'

const SYMBOLS: Record<string, string> = {
  PHP: '₱', USD: '$', EUR: '€', GBP: '£', JPY: '¥', SGD: 'S$', AUD: 'A$', CAD: 'C$',
  HKD: 'HK$', KRW: '₩', CNY: '¥', AED: 'AED ', SAR: 'SAR ', NZD: 'NZ$',
}

export const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'SGD', 'AUD', 'CAD', 'HKD', 'KRW', 'CNY', 'AED', 'SAR', 'NZD']

export function toMinor(value: string | number): number {
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^0-9.-]/g, ''))
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100)
}

export function fromMinor(minor: number): number {
  return minor / 100
}

export function formatMoney(minor: number, currency = BASE, opts: { hide?: boolean; sign?: boolean } = {}): string {
  const sym = SYMBOLS[currency] ?? `${currency} `
  if (opts.hide) return `${sym}••••`
  const abs = Math.abs(minor) / 100
  const whole = Number.isInteger(abs)
  const text = abs.toLocaleString('en-PH', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
  const neg = minor < 0 ? '−' : opts.sign && minor > 0 ? '+' : ''
  return `${neg}${sym}${text}`
}

/** Convert minor units in `currency` to PHP minor units. `rate` = PHP per 1 unit of currency. */
export function toBase(minor: number, currency: string, rate: number | undefined): number {
  if (currency === BASE) return minor
  if (!rate || !Number.isFinite(rate)) return 0
  return Math.round(minor * rate)
}
