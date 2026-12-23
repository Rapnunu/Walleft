import {
  Banknote, Briefcase, Bus, CirclePlus, Coffee, GraduationCap, Landmark, Laptop, PiggyBank, Pill, Receipt,
  ShieldAlert, ShoppingBag, Smartphone, Tag, Ticket, Utensils, Wallet, Wifi, type LucideIcon,
} from 'lucide-react'
import type { AccountType, Category, CategoryGroup } from '../lib/types'

const BY_NAME: Record<string, LucideIcon> = {
  food: Utensils, transport: Bus, medical: Pill, emergency: ShieldAlert, bills: Receipt, school: GraduationCap,
  'load & internet': Wifi, fun: Ticket, shopping: ShoppingBag, 'eating out': Coffee, savings: PiggyBank,
  allowance: Wallet, salary: Briefcase, 'client pay': Laptop, 'other income': CirclePlus,
}

/** Chart colours for the groups, checked for colour-blind readers. Every use is also labelled. */
export const GROUP_COLOR: Record<CategoryGroup, string> = {
  need: '#2f62b0',
  want: '#e08a1e',
  savings: '#1c8a52',
  income: '#0b6b3f',
}

export function CatIcon({ category, size = 'md' }: { category?: Pick<Category, 'name' | 'group'> | null; size?: 'sm' | 'md' }) {
  const Icon = (category && BY_NAME[category.name.toLowerCase()]) || Tag
  return (
    <span className="inline-flex w-5 shrink-0 items-center justify-center opacity-70" aria-hidden="true">
      <Icon className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} strokeWidth={1.75} />
    </span>
  )
}

const ACCOUNT: Record<AccountType, LucideIcon> = { cash: Banknote, ewallet: Smartphone, bank: Landmark, savings: PiggyBank, other: Wallet }

export function AccountIcon({ type }: { type: AccountType }) {
  const Icon = ACCOUNT[type] ?? Wallet
  return (
    <span className="inline-flex w-5 shrink-0 items-center justify-center opacity-70" aria-hidden="true">
      <Icon className="h-5 w-5" strokeWidth={1.75} />
    </span>
  )
}

export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-zinc-900 ${className}`}>
      <svg viewBox="0.35 -1.7 24 24" className="h-[72%] w-[72%]" fill="none" aria-hidden="true">
        <path d="M3.6 7.6 7.4 16.4 11 10.6 14.6 16.4 16.5 12.6" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16.5 12.6 19 7.6" stroke="#22c55e" strokeWidth="3" strokeLinecap="round" />
        <path d="M15.9 6.9 20.9 4.2 21.1 9.9Z" fill="#22c55e" stroke="#22c55e" strokeWidth="0.8" strokeLinejoin="round" />
      </svg>
    </span>
  )
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="text-[17px] font-semibold">Walleft</span>
    </span>
  )
}
