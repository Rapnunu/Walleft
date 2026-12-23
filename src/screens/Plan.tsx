import { Plus, Repeat } from 'lucide-react'
import type { Data } from '../useData'
import { label } from '../lib/dates'
import { isAwaited } from '../lib/forecast'
import { formatMoney } from '../lib/money'
import type { Occurrence } from '../lib/schedule'
import type { Planned } from '../lib/types'
import { Button, Card, CardHeader, Empty, Money, PageHeader } from '../components/ui'
import { CatIcon } from '../components/icons'
import { REPEAT_LABELS } from '../components/PlanForm'

function Badge({ tone, children }: { tone: 'red' | 'zinc' | 'green'; children: React.ReactNode }) {
  const s = { red: 'bg-red-50 text-red-700', zinc: 'bg-zinc-100 text-zinc-600', green: 'bg-emerald-50 text-emerald-700' }[tone]
  return <span className={`ml-2 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${s}`}>{children}</span>
}

export function Plan({ data, onAdd, onOccurrence, onEdit }: { data: Data; onAdd: () => void; onOccurrence: (o: Occurrence) => void; onEdit: (p: Planned) => void }) {
  const hide = data.settings.hideBalances
  const fc = data.outlook(30)
  const rows = fc.days.filter((d) => d.items.length > 0)
  const cat = (id?: string) => data.categories.find((c) => c.id === id)
  const fallback = (p: Planned) => ({ name: '', group: p.type === 'income' ? 'income' as const : 'need' as const })

  return (
    <div>
      <PageHeader title="Plan" subtitle="Income and bills you expect, and your everyday money after each"
        action={<Button onClick={onAdd}><Plus className="h-4 w-4" strokeWidth={2.5} /><span className="hidden sm:inline">Plan income or bill</span><span className="sm:hidden">Add</span></Button>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Next 30 days" subtitle={`Balances leave out savings and include about ${formatMoney(data.usual ?? data.safe.dailyLimit, 'PHP', { hide })} a day of spending`} />
          {rows.length === 0 ? <Empty>No income or bills planned yet.</Empty> : (
            <ol className="relative">
              {rows.map((d, idx) => (
                <li key={d.date} className="relative pb-5 pl-6 last:pb-0">
                  {idx < rows.length - 1 && <span className="absolute left-[5px] top-3 h-full w-px bg-zinc-200" aria-hidden="true" />}
                  <span className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-zinc-900 bg-white" aria-hidden="true" />
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[13px] font-semibold">{label(d.date, data.today)}</p>
                    <p className={`text-xs ${d.balance < 0 ? 'text-red-600' : d.balance < data.safe.buffer ? 'text-amber-700' : 'text-zinc-500'}`}>
                      Balance after <Money value={d.balance} hide={hide} className="font-semibold" />
                    </p>
                  </div>
                  <ul className="mt-1.5 -mx-2">
                    {d.items.map((o) => {
                      const logged = o.planned.id.startsWith('txn:')
                      return (
                        <li key={o.planned.id + o.date}>
                          <button onClick={() => !logged && onOccurrence(o)} disabled={logged} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left enabled:hover:bg-zinc-50">
                            <CatIcon category={cat(o.planned.categoryId) ?? fallback(o.planned)} />
                            <span className="flex min-w-0 flex-1 items-center text-sm font-medium">
                              <span className="truncate">{o.planned.name}</span>
                              {o.overdue && <Badge tone="red">Overdue</Badge>}
                              {!o.overdue && isAwaited(o, data.today) && <Badge tone="zinc">Not received yet</Badge>}
                              {logged && <Badge tone="green">Logged</Badge>}
                              {o.planned.certainty === 'maybe' && <Badge tone="zinc">Maybe</Badge>}
                            </span>
                            <Money value={o.planned.type === 'income' ? o.planned.amount : -o.planned.amount} currency={o.planned.currency} sign hide={hide}
                              className={`text-sm font-semibold ${o.planned.type === 'income' ? 'text-emerald-600' : ''}`} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="self-start lg:col-span-2">
          <CardHeader title="All planned items" subtitle="Tap one to edit or delete it" />
          {data.planned.length === 0 ? <Empty>Add your allowance, salary, client pay and regular bills.</Empty> : (
            <ul className="-mx-2">
              {data.planned.map((p) => (
                <li key={p.id}>
                  <button onClick={() => onEdit(p)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-zinc-50">
                    <CatIcon category={cat(p.categoryId) ?? fallback(p)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="flex items-center gap-1 text-xs text-zinc-500">{p.repeat !== 'none' && <Repeat className="h-3 w-3" />}{REPEAT_LABELS[p.repeat]}{p.repeat === 'none' ? `, ${label(p.startDate, data.today)}` : ''}</span>
                    </span>
                    <Money value={p.type === 'income' ? p.amount : -p.amount} currency={p.currency} sign hide={hide} className={`text-sm font-semibold ${p.type === 'income' ? 'text-emerald-600' : ''}`} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
