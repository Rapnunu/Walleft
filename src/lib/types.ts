import type { Day } from './dates'

export type AccountType = 'cash' | 'ewallet' | 'bank' | 'savings' | 'other'
export type CategoryGroup = 'need' | 'want' | 'savings' | 'income'
export type TxnType = 'expense' | 'income' | 'transfer'
export type Repeat = 'none' | 'weekly' | 'biweekly' | 'semimonthly' | 'monthly'
export type Certainty = 'sure' | 'likely' | 'maybe'

interface Row {
  id: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export interface Account extends Row {
  name: string
  type: AccountType
  currency: string
  /** Opening balance in minor units of `currency`. */
  openingBalance: number
  archived?: boolean
}

export interface Category extends Row {
  name: string
  group: CategoryGroup
  icon: string
  /** Monthly spending limit in PHP minor units. */
  monthlyBudget?: number
}

export interface Txn extends Row {
  date: Day
  type: TxnType
  /** Minor units in the source account's currency. */
  amount: number
  currency: string
  accountId: string
  /** Transfers only. */
  toAccountId?: string
  /** Transfers between currencies: amount received, in the target account's currency. */
  toAmount?: number
  categoryId?: string
  note?: string
  /** PHP per 1 unit of `currency` when recorded. */
  fxRateToPhp?: number
  plannedId?: string
  /** True for entries made by correcting an account balance; not counted as spending. */
  adjustment?: boolean
  /** The planned occurrence date this transaction recorded. */
  plannedDate?: string
}

export interface Planned extends Row {
  name: string
  type: 'income' | 'expense'
  amount: number
  currency: string
  accountId: string
  categoryId?: string
  startDate: Day
  repeat: Repeat
  endDate?: Day
  certainty: Certainty
  /** Occurrence dates already recorded as transactions or skipped. */
  handled: Day[]
}

export interface FxRate {
  currency: string
  /** PHP per 1 unit. */
  rate: number
  date: string
  source: 'frankfurter' | 'er-api' | 'manual'
}

export interface Settings {
  onboarded: boolean
  periodMode: 'income' | 'weekly'
  bufferOverride: number | null
  currencies: string[]
  hideBalances: boolean
  autoLockSeconds: number
  tipsEnabled: boolean
  /** tip key -> ISO day until which it is hidden; 'forever' to never show. */
  dismissedTips: Record<string, string>
  lock: { salt: string; hash: string; iterations: number } | null
}

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  periodMode: 'income',
  bufferOverride: null,
  currencies: [],
  hideBalances: false,
  autoLockSeconds: 60,
  tipsEnabled: true,
  dismissedTips: {},
  lock: null,
}
