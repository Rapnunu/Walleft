import { Plus } from 'lucide-react'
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
  return <span className={`ml-2 shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium ${s}`}>{children}</span>
}

export function Plan({ data, onAdd, onOccurrence, onEdit }: { data: Data; onAdd: () => void; onOccurrence: (o: Occurrence) => void; onEdit: (p: Planned) => void }) {
  const hide = data.settings.hideBalances
  const fc = data.outlook(30)
  const rows = fc.days.filter((d) => d.items.length > 0)
  const cat = (id?: string) => data.categories.find((c) => c.id === id)
  const fallback = (p: Planned) => ({ name: '', group: p.type === 'income' ? 'income' as const : 'need' as const })

  return (
    <div>
      <PageHeader title="Plan" action={<Button onClick={onAdd}><Plus className="h-4 w-4" strokeWidth={2.5} /><span className="hidden sm:inline">Plan income or bill</span><span className="sm:hidden">Add</span></Button>} />
      <div className="grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Card>
          <CardHeader title="Next 30 days" subtitle={`What is left leaves out savings and includes about ${formatMoney(data.usual ?? data.safe.dailyLimit, 'PHP', { hide })} a day of spending`} />
          {rows.length === 0 ? <Empty>No income or bills planned yet.</Empty> : (
            <ol className="divide-y divide-zinc-200">
              {rows.map((d) => (
                <li key={d.date} className="flex gap-4 py-3 text-[15px]">
                  <p className="w-[5.25rem] shrink-0 text-sm leading-[1.6] text-zinc-500">{label(d.date, data.today)}</p>
                  <div className="min-w-0 flex-1">
                    <ul>
                      {d.items.map((o) => {
                        const logged = o.planned.id.startsWith('txn:')
                        return (
                          <li key={o.planned.id + o.date}>
                            <button onClick={() => !logged && onOccurrence(o)} disabled={logged} className="flex w-full items-baseline gap-3 pb-1 text-left enabled:hover:underline">
                              <span className="flex min-w-0 flex-1 items-baseline">
                                <span className="truncate">{o.planned.name}</span>
                                {o.overdue && <Badge tone="red">Overdue</Badge>}
                                {!o.overdue && isAwaited(o, data.today) && <Badge tone="zinc">Not received yet</Badge>}
                                {logged && <Badge tone="green">Logged</Badge>}
                                {o.planned.certainty === 'maybe' && <Badge tone="zinc">Maybe</Badge>}
                              </span>
                              <Money value={o.planned.type === 'income' ? o.planned.amount : -o.planned.amount} currency={o.planned.currency} sign hide={hide}
                                className={`font-semibold ${o.planned.type === 'income' ? 'text-emerald-600' : ''}`} />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                    <p className={`text-right text-[13px] ${d.balance < 0 ? 'text-red-600' : d.balance < data.safe.buffer ? 'text-amber-700' : 'text-zinc-500'}`}>
                      <Money value={d.balance} hide={hide} /> left after
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="self-start">
          <CardHeader title="All planned items" subtitle="Tap one to edit or delete it" />
          {data.planned.length === 0 ? <Empty>Add your allowance, salary, client pay and regular bills.</Empty> : (
            <ul className="divide-y divide-zinc-200">
              {data.planned.map((p) => (
                <li key={p.id}>
                  <button onClick={() => onEdit(p)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-zinc-50">
                    <CatIcon category={cat(p.categoryId) ?? fallback(p)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{p.name}</span>
                      <span className="block text-[13px] text-zinc-500">{REPEAT_LABELS[p.repeat]}{p.repeat === 'none' ? `, ${label(p.startDate, data.today)}` : ''}</span>
                    </span>
                    <Money value={p.type === 'income' ? p.amount : -p.amount} currency={p.currency} sign hide={hide} className={`text-[15px] font-semibold ${p.type === 'income' ? 'text-emerald-600' : ''}`} />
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
