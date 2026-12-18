import type { Data } from '../useData'
import { label } from '../lib/dates'
import { forecast } from '../lib/forecast'
import type { Occurrence } from '../lib/schedule'
import type { Planned } from '../lib/types'
import { Button, Card, Empty, Money } from '../components/ui'
import { REPEAT_LABELS } from '../components/PlanForm'

export function Plan({ data, onAdd, onOccurrence, onEdit }: { data: Data; onAdd: () => void; onOccurrence: (o: Occurrence) => void; onEdit: (p: Planned) => void }) {
  const hide = data.settings.hideBalances
  const fc = forecast(data.total, data.plannedAndFuture, data.rates, data.today, 30)
  const rows = fc.days.filter((d) => d.items.length > 0)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Next 30 days</h1>
        <Button onClick={onAdd} className="py-2">+ Plan</Button>
      </div>
      <Card>
        {rows.length === 0 ? <Empty>No income or bills planned yet.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((d) => (
              <li key={d.date} className="py-3">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>{label(d.date, data.today)}</span>
                  <span className={d.balance < 0 ? 'text-rose-600' : d.balance < data.safe.buffer ? 'text-amber-600' : ''}>
                    after: <Money value={d.balance} hide={hide} />
                  </span>
                </div>
                {d.items.map((o) => (
                  <button key={o.planned.id + o.date} onClick={() => !o.planned.id.startsWith('txn:') && onOccurrence(o)} className="flex w-full items-center justify-between rounded-xl py-1.5 text-left hover:bg-slate-50">
                    <span className="font-medium">
                      {o.planned.name}
                      {o.overdue && <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700">overdue</span>}
                      {o.planned.id.startsWith('txn:') && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">logged</span>}
                      {o.planned.certainty === 'maybe' && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">maybe</span>}
                    </span>
                    <Money value={o.planned.type === 'income' ? o.planned.amount : -o.planned.amount} currency={o.planned.currency} sign hide={hide}
                      className={o.planned.type === 'income' ? 'font-semibold text-emerald-700' : 'font-semibold'} />
                  </button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <h2 className="pt-2 text-lg font-bold">All planned items</h2>
      <Card>
        {data.planned.length === 0 ? <Empty>Add your allowance, salary, client pay and regular bills.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {data.planned.map((p) => (
              <li key={p.id}>
                <button onClick={() => onEdit(p)} className="flex w-full items-center justify-between py-3 text-left">
                  <span><span className="font-medium">{p.name}</span><span className="block text-xs text-slate-500">{REPEAT_LABELS[p.repeat]} from {label(p.startDate, data.today)}{p.endDate ? ` to ${label(p.endDate, data.today)}` : ''}</span></span>
                  <Money value={p.type === 'income' ? p.amount : -p.amount} currency={p.currency} sign hide={hide} className="font-semibold" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
