import { useMemo, useState } from 'react'
import { db } from '../db'
import type { Data } from '../useData'
import { label, parts } from '../lib/dates'
import { budgets, isSpend, period, previous, summarize, type BudgetStatus, type PeriodKind } from '../lib/insights'
import { txnBase } from '../lib/forecast'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import { Button, Card, Empty, inputCls, Money, Segmented, Sheet } from '../components/ui'

// Needs / wants / savings use the first three validated categorical slots (they pass all-pairs CVD checks).
const GROUP = {
  need: { label: 'Needs', color: '#257de0' },
  want: { label: 'Wants', color: '#f47230' },
  savings: { label: 'Savings', color: '#00b894' },
} as const
const BAR = '#059669'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const short = (d: string) => { const [, m, day] = parts(d); return `${MONTHS[m - 1]} ${day}` }

export function Dashboard({ data }: { data: Data }) {
  const [kind, setKind] = useState<PeriodKind>('month')
  const [editBudgets, setEditBudgets] = useState(false)
  const hide = data.settings.hideBalances
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const p = period(kind, data.today)
  const s = useMemo(() => summarize(data.txns, data.categories, data.rates, p, data.today), [data.txns, data.categories, data.rates, p.from, p.to, data.today]) // eslint-disable-line react-hooks/exhaustive-deps
  const prev = previous(p)
  const prevSpent = useMemo(() => data.txns.filter((t) => isSpend(t) && t.date >= prev.from && t.date <= prev.to).reduce((a, t) => a + txnBase(t, data.rates), 0), [data.txns, data.rates, prev.from, prev.to])
  const change = prevSpent > 0 ? Math.round(((s.spent - prevSpent) / prevSpent) * 100) : null
  const bud = budgets(data.txns, data.categories, data.rates, data.today)
  const prevLabel = kind === 'week' ? 'last week' : kind === '90d' ? 'the 90 days before' : 'the month before'

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <Segmented value={kind} onChange={setKind} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'lastMonth', label: 'Last mo.' }, { value: '90d', label: '90 days' }]} />
      <p className="text-sm text-slate-500">{p.label}: {short(p.from)} – {short(p.to)}</p>

      <div className="grid grid-cols-2 gap-3">
        <Tile title="Spent" value={m(s.spent)} note={change === null ? 'No spending to compare yet' : `${change > 0 ? '▲' : change < 0 ? '▼' : '='} ${Math.abs(change)}% vs ${prevLabel}`} tone={change !== null && change > 0 ? 'bad' : change !== null && change < 0 ? 'good' : undefined} />
        <Tile title="Received" value={m(s.received)} />
        <Tile title="Net" value={hide ? m(s.net) : formatMoney(s.net, 'PHP', { sign: true })} note="received minus spent" tone={s.received === 0 ? undefined : s.net >= 0 ? 'good' : 'bad'} />
        <Tile title="Daily average" value={m(s.dailyAverage)} note={`over ${p.elapsed} day${p.elapsed === 1 ? '' : 's'}`} />
      </div>

      <Card>
        <h2 className="font-bold">Needs, wants and savings</h2>
        {s.spent === 0 ? <Empty>No spending in this period yet.</Empty> : <GroupBar byGroup={s.byGroup} total={s.spent} hide={hide} />}
      </Card>

      <Card>
        <h2 className="font-bold">Spending {s.bucketSize === 'week' ? 'by week' : 'by day'}</h2>
        {s.spent === 0 ? <Empty>Nothing spent yet.</Empty> : <TimeBars buckets={s.buckets} week={s.bucketSize === 'week'} today={data.today} average={s.bucketSize === 'week' ? s.dailyAverage * 7 : s.dailyAverage} hide={hide} />}
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="font-bold">By category</h2>
        </div>
        {s.byCategory.length === 0 ? <Empty>No spending yet.</Empty> : (
          <ul className="mt-2 space-y-3">
            {s.byCategory.map(({ category, amount }) => (
              <li key={category?.id ?? 'none'}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{category ? `${category.icon} ${category.name}` : 'Uncategorized'}</span>
                  <span className="num font-semibold">{m(amount)} <span className="font-normal text-slate-500">· {Math.round((amount / s.spent) * 100)}%</span></span>
                </div>
                <div className="mt-1 h-2.5 rounded-full bg-slate-100">
                  <div className="h-2.5 rounded-full" style={{ width: `${Math.max(2, (amount / s.byCategory[0].amount) * 100)}%`, background: BAR }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Monthly budgets</h2>
          <button className="text-sm font-semibold text-emerald-700" onClick={() => setEditBudgets(true)}>{bud.length ? 'Edit' : 'Set budgets'}</button>
        </div>
        {bud.length === 0 ? <Empty>Set a monthly limit for categories like Food or Fun, and Wallet will track it and warn you early.</Empty> : (
          <ul className="mt-2 space-y-4">{bud.map((b) => <BudgetRow key={b.category.id} b={b} hide={hide} />)}</ul>
        )}
      </Card>

      <Card>
        <h2 className="font-bold">Biggest expenses</h2>
        {s.top.length === 0 ? <Empty>None yet.</Empty> : (
          <ul className="mt-1 divide-y divide-slate-100">
            {s.top.map((t) => {
              const c = data.categories.find((x) => x.id === t.categoryId)
              return (
                <li key={t.id} className="flex items-center justify-between py-2.5">
                  <span className="min-w-0"><span className="block truncate font-medium">{t.note || c?.name || 'Expense'}</span><span className="text-xs text-slate-500">{c ? `${c.icon} ${c.name} · ` : ''}{label(t.date, data.today)}</span></span>
                  <Money value={txnBase(t, data.rates)} hide={hide} className="shrink-0 font-semibold" />
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <BudgetSheet open={editBudgets} onClose={() => setEditBudgets(false)} data={data} />
    </div>
  )
}

function Tile({ title, value, note, tone }: { title: string; value: string; note?: string; tone?: 'good' | 'bad' }) {
  return (
    <Card className="p-3.5">
      <p className="text-xs font-medium text-slate-500">{title}</p>
      <p className="num mt-0.5 text-xl font-extrabold">{value}</p>
      {note && <p className={`mt-0.5 text-xs ${tone === 'bad' ? 'text-rose-700' : tone === 'good' ? 'text-emerald-700' : 'text-slate-500'}`}>{note}</p>}
    </Card>
  )
}

function GroupBar({ byGroup, total, hide }: { byGroup: Record<'need' | 'want' | 'savings', number>; total: number; hide: boolean }) {
  const keys = (['need', 'want', 'savings'] as const).filter((k) => byGroup[k] > 0)
  return (
    <div className="mt-3">
      <div className="flex h-4 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={keys.map((k) => `${GROUP[k].label} ${Math.round((byGroup[k] / total) * 100)}%`).join(', ')}>
        {keys.map((k) => <div key={k} title={`${GROUP[k].label}: ${formatMoney(byGroup[k], 'PHP', { hide })}`} style={{ width: `${(byGroup[k] / total) * 100}%`, background: GROUP[k].color }} />)}
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2 text-sm">
        {(['need', 'want', 'savings'] as const).map((k) => (
          <li key={k}>
            <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: GROUP[k].color }} />{GROUP[k].label}</span>
            <span className="num block font-semibold">{formatMoney(byGroup[k], 'PHP', { hide })}</span>
            <span className="text-xs text-slate-500">{Math.round((byGroup[k] / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function TimeBars({ buckets, week, today, average, hide }: { buckets: { from: string; to: string; amount: number }[]; week: boolean; today: string; average: number; hide: boolean }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 340, H = 150, top = 14, bottom = 22, padX = 14
  const max = Math.max(...buckets.map((b) => b.amount), average, 1)
  const slot = (W - 2 * padX) / buckets.length
  const bw = Math.max(2, Math.min(28, slot - 2))
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom)
  const every = Math.ceil(buckets.length / 6)
  const a = active !== null ? buckets[active] : null
  return (
    <div className="relative mt-2">
      <p className="h-5 text-sm text-slate-600" aria-live="polite">
        {a ? <><b className="num text-slate-900">{formatMoney(a.amount, 'PHP', { hide })}</b> · {week ? `${short(a.from)} – ${short(a.to)}` : label(a.from, today)}</> : <>Tap a bar for details. Dashed line: average {formatMoney(average, 'PHP', { hide })}</>}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="max-h-60 w-full" role="img" aria-label={`Spending ${week ? 'by week' : 'by day'}`} onMouseLeave={() => setActive(null)}>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="#e2e8f0" />
        {buckets.map((b, i) => {
          const x = padX + i * slot + (slot - bw) / 2
          const h = y(0) - y(b.amount)
          const future = b.from > today
          return (
            <g key={b.from} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)} className="cursor-pointer">
              <rect x={padX + i * slot} y={top} width={slot} height={H - top - bottom} fill="transparent" />
              {b.amount > 0 && <path d={`M${x} ${y(0)}V${y(b.amount) + Math.min(4, h)}q0 -${Math.min(4, h)} ${Math.min(4, bw / 2)} -${Math.min(4, h)}H${x + bw - Math.min(4, bw / 2)}q${Math.min(4, bw / 2)} 0 ${Math.min(4, bw / 2)} ${Math.min(4, h)}V${y(0)}Z`} fill={BAR} opacity={active === null || active === i ? 1 : 0.45} />}
              {future && <rect x={x} y={y(0) - 2} width={bw} height="2" fill="#e2e8f0" />}
              {i % every === 0 && <text x={padX + i * slot + slot / 2} y={H - 6} textAnchor={i === 0 ? 'start' : 'middle'} dx={i === 0 ? -slot / 2 + 2 : 0} fontSize="10" fill="#64748b">{short(b.from)}</text>}
            </g>
          )
        })}
        {average > 0 && <line x1="0" x2={W} y1={y(average)} y2={y(average)} stroke="#334155" strokeDasharray="4 4" strokeWidth="1" opacity="0.6" pointerEvents="none" />}
      </svg>
    </div>
  )
}

function BudgetRow({ b, hide }: { b: BudgetStatus; hide: boolean }) {
  const pct = Math.round(b.share * 100)
  const color = b.state === 'over' ? '#dc2626' : b.state === 'warning' ? '#d97706' : BAR
  const status = b.state === 'over' ? `⚠ Over by ${formatMoney(b.spent - b.budget, 'PHP', { hide })}` : b.state === 'warning' ? (b.share >= 0.8 ? `⚠ ${pct}% used` : `⚠ On pace for ${formatMoney(b.projected, 'PHP', { hide })}`) : `✓ ${formatMoney(b.budget - b.spent, 'PHP', { hide })} left`
  return (
    <li>
      <div className="flex justify-between text-sm">
        <span className="font-medium">{b.category.icon} {b.category.name}</span>
        <span className="num"><b>{formatMoney(b.spent, 'PHP', { hide })}</b> <span className="text-slate-500">of {formatMoney(b.budget, 'PHP', { hide })}</span></span>
      </div>
      <div className="mt-1 h-2.5 rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.category.name} budget`}>
        <div className="h-2.5 rounded-full" style={{ width: `${Math.min(100, Math.max(2, pct))}%`, background: color }} />
      </div>
      <p className={`mt-1 text-xs ${b.state === 'over' ? 'text-rose-700' : b.state === 'warning' ? 'text-amber-700' : 'text-slate-500'}`}>{status} · {b.daysLeft} days left this month</p>
    </li>
  )
}

function BudgetSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: Data }) {
  const cats = data.categories.filter((c) => c.group !== 'income')
  return (
    <Sheet open={open} onClose={onClose} title="Monthly budgets">
      <p className="mb-3 text-sm text-slate-500">Set a monthly limit in pesos. Leave blank for no limit.</p>
      <ul className="divide-y divide-slate-100">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 py-2">
            <span className="font-medium">{c.icon} {c.name}</span>
            <input inputMode="decimal" aria-label={`${c.name} budget`} placeholder="No limit" defaultValue={c.monthlyBudget ? String(fromMinor(c.monthlyBudget)) : ''}
              className={`${inputCls} w-32 py-2 text-right`}
              onBlur={(e) => { const v = e.target.value.trim() ? toMinor(e.target.value) : 0; db.categories.update(c.id, { monthlyBudget: v > 0 ? v : undefined, updatedAt: Date.now() }) }} />
          </li>
        ))}
      </ul>
      <Button className="mt-4 w-full" onClick={onClose}>Done</Button>
    </Sheet>
  )
}
