import { useState } from 'react'
import { addTxn } from '../actions'
import { db, stamp } from '../db'
import type { Data } from '../useData'
import { today } from '../lib/dates'
import { BASE, COMMON_CURRENCIES, fromMinor, toBase, toMinor } from '../lib/money'
import { rateOf } from '../lib/forecast'
import type { Account, AccountType } from '../lib/types'
import { Button, Card, Field, inputCls, Money, Sheet } from '../components/ui'

const TYPES: { value: AccountType; label: string; icon: string }[] = [
  { value: 'cash', label: 'Cash', icon: '💵' }, { value: 'ewallet', label: 'E-wallet', icon: '📱' },
  { value: 'bank', label: 'Bank', icon: '🏦' }, { value: 'savings', label: 'Savings', icon: '🐖' }, { value: 'other', label: 'Other', icon: '👛' },
]
export const typeIcon = (t: AccountType) => TYPES.find((x) => x.value === t)?.icon ?? '👛'

export function Accounts({ data, onOpen }: { data: Data; onOpen: (accountId: string) => void }) {
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const hide = data.settings.hideBalances
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Accounts</h1>
        <Button onClick={() => setEditing('new')} className="py-2">+ Account</Button>
      </div>
      <Card>
        <p className="text-sm text-slate-500">Total in pesos</p>
        <Money value={data.total} hide={hide} className="text-3xl font-extrabold" />
      </Card>
      <Card>
        <ul className="divide-y divide-slate-100">
          {data.accounts.filter((a) => !a.archived).map((a) => {
            const bal = data.balances[a.id] ?? 0
            return (
              <li key={a.id} className="flex items-center justify-between gap-2 py-3">
                <button className="flex flex-1 items-center gap-3 text-left" onClick={() => onOpen(a.id)}>
                  <span className="text-2xl">{typeIcon(a.type)}</span>
                  <span><span className="font-semibold">{a.name}</span>
                    {a.currency !== BASE && <span className="block text-xs text-slate-500">≈ <Money value={toBase(bal, a.currency, rateOf(data.rates, a.currency))} hide={hide} /></span>}
                  </span>
                </button>
                <Money value={bal} currency={a.currency} hide={hide} className={`font-bold ${bal < 0 ? 'text-rose-600' : ''}`} />
                <button className="rounded-full px-2 py-1 text-slate-400 hover:bg-slate-100" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a)}>✎</button>
              </li>
            )
          })}
        </ul>
        {data.accounts.some((a) => a.archived) && <p className="pt-2 text-xs text-slate-400">Archived accounts are hidden.</p>}
      </Card>
      <AccountForm open={editing !== null} account={editing === 'new' ? undefined : editing ?? undefined} data={data} onClose={() => setEditing(null)} />
    </div>
  )
}

export function AccountForm({ open, onClose, account, data }: { open: boolean; onClose: () => void; account?: Account; data: Data }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('cash')
  const [currency, setCurrency] = useState('PHP')
  const [balance, setBalance] = useState('')
  const [key, setKey] = useState<string | null>(null)
  const id = account?.id ?? 'new'
  if (open && key !== id) {
    setKey(id)
    setName(account?.name ?? ''); setType(account?.type ?? 'cash'); setCurrency(account?.currency ?? 'PHP')
    setBalance(account ? String(fromMinor(data.balances[account.id] ?? 0)) : '')
  }
  if (!open && key !== null) setKey(null)
  const currencies = ['PHP', ...new Set([...data.settings.currencies, ...COMMON_CURRENCIES])]

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const target = toMinor(balance || '0')
    if (account) {
      await db.accounts.update(account.id, { name: name.trim().slice(0, 40), type, updatedAt: Date.now() })
      const diff = target - (data.balances[account.id] ?? 0)
      if (diff !== 0) {
        await addTxn({ date: today(), type: diff > 0 ? 'income' : 'expense', amount: Math.abs(diff), currency: account.currency, accountId: account.id, note: 'Balance adjustment', adjustment: true })
      }
    } else {
      await db.accounts.add(stamp({ name: name.trim().slice(0, 40), type, currency, openingBalance: target }) as Account)
    }
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={account ? `Edit ${account.name}` : 'New account'}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Name"><input className={inputCls} value={name} maxLength={40} placeholder="GCash, BDO, Cash wallet" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Type" hint="Only a nickname and balance are stored. Never enter account numbers or PINs.">
          <div className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <button type="button" key={t.value} onClick={() => setType(t.value)} className={`rounded-full px-3 py-2 text-sm ring-1 ${type === t.value ? 'bg-emerald-600 text-white ring-emerald-600' : 'ring-slate-200'}`}>{t.icon} {t.label}</button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Currency">
            <select className={inputCls} value={currency} disabled={!!account} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={account ? 'Actual balance now' : 'Balance now'}><input inputMode="decimal" className={inputCls} value={balance} onChange={(e) => setBalance(e.target.value.replace(/[^0-9.-]/g, ''))} /></Field>
        </div>
        {account && <p className="text-xs text-slate-500">Changing the balance adds a "Balance adjustment" entry so your history stays correct.</p>}
        <div className="flex gap-2">
          {account && <Button kind="ghost" onClick={async () => { await db.accounts.update(account.id, { archived: !account.archived, updatedAt: Date.now() }); onClose() }}>{account.archived ? 'Unarchive' : 'Archive'}</Button>}
          <Button type="submit" className="flex-1">Save</Button>
        </div>
      </form>
    </Sheet>
  )
}
