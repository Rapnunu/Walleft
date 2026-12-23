import { useState } from 'react'
import { Pencil, Plus, Scale } from 'lucide-react'
import { BalanceSheet } from '../components/BalanceSheet'
import { db, stamp } from '../db'
import { useOnce } from '../lib/useOnce'
import type { Data } from '../useData'
import { BASE, COMMON_CURRENCIES, toBase, toMinor } from '../lib/money'
import { rateOf } from '../lib/forecast'
import type { Account, AccountType } from '../lib/types'
import { Button, Field, inputCls, Money, Notice, PageHeader, Sheet } from '../components/ui'
import { AccountIcon } from '../components/icons'

const TYPES: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Cash' }, { value: 'ewallet', label: 'E-wallet' }, { value: 'bank', label: 'Bank' }, { value: 'savings', label: 'Savings' }, { value: 'other', label: 'Other' },
]
const typeLabel = (t: AccountType) => TYPES.find((x) => x.value === t)?.label ?? 'Other'

export function Accounts({ data, onOpen }: { data: Data; onOpen: (accountId: string) => void }) {
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const hide = data.settings.hideBalances
  const active = data.accounts.filter((a) => !a.archived)
  const archived = data.accounts.filter((a) => a.archived)
  return (
    <div>
      <PageHeader title="Accounts" subtitle="Cash, e-wallets, banks and savings"
        action={<Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" strokeWidth={2.5} /><span className="hidden sm:inline">Add account</span><span className="sm:hidden">Add</span></Button>} />
      <section className="mb-4 rounded-3xl bg-zinc-950 p-6 text-white md:mb-5 md:p-7">
        <p className="text-[13px] text-zinc-400">Total balance in pesos</p>
        <Money value={data.total} hide={hide} animate className="mt-2 block text-4xl font-semibold tracking-tight md:text-5xl" />
        <p className="mt-2 text-sm text-zinc-400">Across {active.length} account{active.length === 1 ? '' : 's'}</p>
        {active.length > 0 && (
          <button onClick={() => setChecking(active[0].id)} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-white/10 px-3.5 text-[13px] font-medium text-white hover:bg-white/20">
            <Scale className="h-4 w-4" />Does this match your real money?
          </button>
        )}
      </section>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {active.map((a) => {
          const bal = data.balances[a.id] ?? 0
          return (
            <li key={a.id} className="flex items-center rounded-2xl border border-zinc-200/80 bg-white pr-2 transition hover:border-zinc-300">
              <button className="flex min-w-0 flex-1 items-center gap-3 p-4 text-left" onClick={() => onOpen(a.id)} aria-label={`${a.name} history`}>
                <AccountIcon type={a.type} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{a.name}</span>
                  <span className="block text-xs text-zinc-500">{typeLabel(a.type)}{a.currency !== BASE ? ` · ${a.currency}` : ''}</span>
                </span>
                <span className="text-right">
                  <Money value={bal} currency={a.currency} hide={hide} animate className={`block text-base font-semibold ${bal < 0 ? 'text-red-600' : ''}`} />
                  {a.currency !== BASE && <span className="block text-xs text-zinc-500">≈ <Money value={toBase(bal, a.currency, rateOf(data.rates, a.currency))} hide={hide} /></span>}
                </span>
              </button>
              <button className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a)}>
                <Pencil className="h-4 w-4" />
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-center text-xs text-zinc-500">Tap an account to see its history.</p>
      {archived.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[13px] font-medium text-zinc-700">Archived</h2>
          <p className="mt-0.5 text-[13px] text-zinc-500">Not counted in your balance or daily limit. Tap one to bring it back.</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {archived.map((a) => <li key={a.id}><Button size="sm" kind="outline" onClick={() => setEditing(a)}>{a.name}</Button></li>)}
          </ul>
        </section>
      )}
      <AccountForm open={editing !== null} account={editing === 'new' ? undefined : editing ?? undefined} data={data} onClose={() => setEditing(null)} onCheck={(id) => { setEditing(null); setChecking(id) }} />
      {checking && <BalanceSheet data={data} accountId={checking} onPick={setChecking} onClose={() => setChecking(null)} />}
    </div>
  )
}

function AccountForm({ open, onClose, onCheck, account, data }: { open: boolean; onClose: () => void; onCheck: (id: string) => void; account?: Account; data: Data }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('cash')
  const [currency, setCurrency] = useState('PHP')
  const [balance, setBalance] = useState('')
  const [key, setKey] = useState<string | null>(null)
  const once = useOnce()
  const id = account?.id ?? 'new'
  if (open && key !== id) {
    setKey(id)
    setName(account?.name ?? ''); setType(account?.type ?? 'cash'); setCurrency(account?.currency ?? 'PHP')
    setBalance('')
  }
  if (!open && key !== null) setKey(null)
  const currencies = ['PHP', ...new Set([...data.settings.currencies, ...COMMON_CURRENCIES])]

  async function save() {
    if (!name.trim()) return
    if (account) {
      await db.accounts.update(account.id, { name: name.trim().slice(0, 40), type, updatedAt: Date.now() })
    } else {
      await db.accounts.add(stamp({ name: name.trim().slice(0, 40), type, currency, openingBalance: toMinor(balance || '0') }) as Account)
    }
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={account ? `Edit ${account.name}` : 'New account'}>
      <form onSubmit={(e) => { e.preventDefault(); once(save) }} className="space-y-4">
        <Field label="Name"><input className={inputCls} value={name} maxLength={40} placeholder="GCash, BDO, Cash wallet" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Type">
          <div className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <button type="button" key={t.value} onClick={() => setType(t.value)}
                className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-[13px] font-medium transition ${type === t.value ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Currency">
            <select className={inputCls} value={currency} disabled={!!account} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          {account ? (
            <Field label="Balance"><Button kind="outline" className="w-full" onClick={() => onCheck(account.id)}>Check balance</Button></Field>
          ) : <Field label="Balance now"><input inputMode="decimal" className={inputCls} value={balance} onChange={(e) => setBalance(e.target.value.replace(/[^0-9.-]/g, ''))} /></Field>}
        </div>
        {!account && <Notice>Only a nickname and balance are stored. Never enter account numbers or PINs.</Notice>}
        <div className="flex gap-2 pt-1">
          {account && <Button kind="outline" onClick={async () => { await db.accounts.update(account.id, { archived: !account.archived, updatedAt: Date.now() }); onClose() }}>{account.archived ? 'Unarchive' : 'Archive'}</Button>}
          <Button type="submit" className="flex-1">Save</Button>
        </div>
      </form>
    </Sheet>
  )
}
