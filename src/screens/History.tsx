import { useMemo, useState } from 'react'
import { ArrowRightLeft, Search } from 'lucide-react'
import type { Data } from '../useData'
import { label } from '../lib/dates'
import type { Txn } from '../lib/types'
import { Card, Empty, inputCls, Money, PageHeader } from '../components/ui'
import { CatIcon } from '../components/icons'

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
  const selectCls = inputCls

  return (
    <div>
      <PageHeader title="History" subtitle={`${list.length} entr${list.length === 1 ? 'y' : 'ies'}`} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:mb-5 md:grid-cols-[1fr_200px_200px] md:gap-3">
        <div className="relative col-span-2 md:col-span-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input className={`${inputCls} pl-10`} placeholder="Search notes or categories" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        </div>
        <select className={selectCls} value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Account">
          <option value="">All accounts</option>
          {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select className={selectCls} value={category || group} aria-label="Category" onChange={(e) => {
          const v = e.target.value
          if (['need', 'want', 'savings', 'income'].includes(v)) { setGroup(v); setCategory('') } else { setCategory(v); setGroup('') }
        }}>
          <option value="">All categories</option>
          <optgroup label="Groups"><option value="need">Needs</option><option value="want">Wants</option><option value="savings">Savings</option></optgroup>
          <optgroup label="Categories">{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
        </select>
      </div>

      {list.length === 0 ? <Card><Empty>{data.txns.length === 0 ? 'No entries yet. Add one with the + button.' : 'No entries match. Try another search or filter.'}</Empty></Card> : (
        <div className="space-y-4">
          {[...byDay].map(([day, rows]) => (
            <section key={day}>
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">{label(day, data.today)}</h2>
              <Card className="p-2 md:p-2">
                <ul>
                  {rows.map((t) => {
                    const c = cat(t.categoryId)
                    const transfer = t.type === 'transfer'
                    const title = transfer ? `${acc(t.accountId)?.name ?? '?'} to ${acc(t.toAccountId)?.name ?? '?'}` : t.note || c?.name || (t.adjustment ? 'Balance adjustment' : 'Entry')
                    const sub = transfer ? t.note ?? 'Transfer' : [c?.name, acc(t.accountId)?.name].filter(Boolean).join(' · ')
                    return (
                      <li key={t.id}>
                        <button className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-zinc-50" onClick={() => onEdit(t)}>
                          {transfer
                            ? <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600"><ArrowRightLeft className="h-[18px] w-[18px]" /></span>
                            : <CatIcon category={c} />}
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span><span className="block truncate text-xs text-zinc-500">{sub}</span></span>
                          <Money value={t.type === 'expense' ? -t.amount : t.amount} currency={t.currency} sign={t.type === 'income'} hide={hide}
                            className={`shrink-0 text-sm font-semibold ${t.type === 'income' ? 'text-emerald-600' : transfer ? 'text-zinc-500' : ''}`} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
