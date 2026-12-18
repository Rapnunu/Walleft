import { useMemo, useState } from 'react'
import type { Data } from '../useData'
import { label } from '../lib/dates'
import type { Txn } from '../lib/types'
import { Card, Empty, inputCls, Money } from '../components/ui'

export function History({ data, accountFilter, onEdit }: { data: Data; accountFilter?: string; onEdit: (t: Txn) => void }) {
  const [q, setQ] = useState('')
  const [account, setAccount] = useState(accountFilter ?? '')
  const [category, setCategory] = useState('')
  const [group, setGroup] = useState('')
  const hide = data.settings.hideBalances
  const cat = (id?: string) => data.categories.find((c) => c.id === id)
  const acc = (id?: string) => data.accounts.find((a) => a.id === id)

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.txns
      .filter((t) => !account || t.accountId === account || t.toAccountId === account)
      .filter((t) => !category || t.categoryId === category)
      .filter((t) => !group || cat(t.categoryId)?.group === group)
      .filter((t) => !needle || (t.note ?? '').toLowerCase().includes(needle) || (cat(t.categoryId)?.name ?? '').toLowerCase().includes(needle))
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.txns, q, account, category, group])

  const byDay = new Map<string, Txn[]>()
  for (const t of list.slice(0, 500)) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t])

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">History</h1>
      <div className="grid grid-cols-2 gap-2">
        <input className={`${inputCls} col-span-2`} placeholder="Search notes or categories" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inputCls} value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Account">
          <option value="">All accounts</option>
          {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select className={inputCls} value={category || group} aria-label="Category" onChange={(e) => {
          const v = e.target.value
          if (['need', 'want', 'savings', 'income'].includes(v)) { setGroup(v); setCategory('') } else { setCategory(v); setGroup('') }
        }}>
          <option value="">All categories</option>
          <option value="need">— Needs</option><option value="want">— Wants</option><option value="savings">— Savings</option>
          {data.categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
      </div>
      {list.length === 0 ? <Card><Empty>No entries yet. Tap + to add one.</Empty></Card> : [...byDay].map(([day, rows]) => (
        <Card key={day}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{label(day, data.today)}</p>
          <ul className="divide-y divide-slate-100">
            {rows.map((t) => {
              const c = cat(t.categoryId)
              const title = t.type === 'transfer' ? `${acc(t.accountId)?.name ?? '?'} → ${acc(t.toAccountId)?.name ?? '?'}` : t.note || c?.name || 'Entry'
              const sub = t.type === 'transfer' ? t.note ?? 'Transfer' : `${c ? `${c.icon} ${c.name} · ` : ''}${acc(t.accountId)?.name ?? ''}`
              return (
                <li key={t.id}>
                  <button className="flex w-full items-center justify-between py-2.5 text-left" onClick={() => onEdit(t)}>
                    <span className="min-w-0"><span className="block truncate font-medium">{title}</span><span className="block truncate text-xs text-slate-500">{sub}</span></span>
                    <Money value={t.type === 'expense' ? -t.amount : t.amount} currency={t.currency} sign={t.type === 'income'} hide={hide}
                      className={`shrink-0 font-semibold ${t.type === 'income' ? 'text-emerald-700' : t.type === 'transfer' ? 'text-slate-500' : ''}`} />
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>
      ))}
    </div>
  )
}
