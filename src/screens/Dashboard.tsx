import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CircleCheck } from 'lucide-react'
import { db } from '../db'
import type { Data } from '../useData'
import { label, parts } from '../lib/dates'
import { budgets, isSpend, period, previous, summarize, type BudgetStatus, type PeriodKind } from '../lib/insights'
import { txnBase } from '../lib/forecast'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import { Button, Card, CardHeader, Empty, inputCls, Money, PageHeader, Segmented, Sheet } from '../components/ui'
import { CatIcon, GROUP_COLOR } from '../components/icons'

const GROUPS = [
  { key: 'need', label: 'Needs' },
  { key: 'want', label: 'Wants' },
  { key: 'savings', label: 'Savings' },
] as const
const BAR = '#18181b'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const short = (d: string) => { const [, m, day] = parts(d); return `${MONTHS[m - 1]} ${day}` }

export function Dashboard({ data }: { data: Data }) {
  const [kind, setKind] = useState<PeriodKind>('month')
  const [editBudgets, setEditBudgets] = useState(false)
  const hide = data.settings.hideBalances
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const p = period(kind, data.today)
  const s = useMemo(() => summarize(data.txns, data.categories, data.rates, p, data.today, new Set(data.accounts.filter((a) => a.type === 'savings').map((a) => a.id))), [data.txns, data.categories, data.rates, data.accounts, p.from, p.to, data.today]) // eslint-disable-line react-hooks/exhaustive-deps
  const prev = previous(p)
  const prevSpent = useMemo(() => data.txns.filter((t) => isSpend(t) && t.date >= prev.from && t.date <= prev.to).reduce((a, t) => a + txnBase(t, data.rates), 0), [data.txns, data.rates, prev.from, prev.to])
  const change = prevSpent > 0 ? Math.round(((s.spent - prevSpent) / prevSpent) * 100) : null
  const bud = budgets(data.txns, data.categories, data.rates, data.today)
  const prevLabel = kind === 'week' ? 'last week' : kind === '90d' ? 'previous 90 days' : 'month before'

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={`${p.label} · ${short(p.from)} – ${short(p.to)}`}
        action={<Segmented className="hidden w-[22rem] md:flex" value={kind} onChange={setKind} options={OPTIONS} />} />
      <Segmented className="mb-4 md:hidden" value={kind} onChange={setKind} options={OPTIONS} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        <Tile title="Spent" value={<Money value={s.spent} hide={hide} animate />} note={change === null ? 'Nothing to compare yet' : (
          <span className={`inline-flex items-center gap-0.5 ${change > 0 ? 'text-red-600' : change < 0 ? 'text-emerald-600' : ''}`}>
            {change > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : change < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : null}
            {Math.abs(change)}% <span className="text-zinc-500">vs {prevLabel}</span>
          </span>
        )} />
        <Tile title="Received" value={<Money value={s.received} hide={hide} animate />} />
        <Tile title="Net" value={<Money value={s.net} hide={hide} sign animate />} note="Received minus spent" />
        <Tile title="Daily average" value={<Money value={s.dailyAverage} hide={hide} animate />} note={`Over ${p.elapsed} day${p.elapsed === 1 ? '' : 's'}`} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:mt-5 lg:grid-cols-2 lg:gap-5">
        <Card className="lg:col-span-2">
          <CardHeader title={`Spending ${s.bucketSize === 'week' ? 'by week' : 'by day'}`} subtitle="Tap or hover a bar for details" />
          {s.spent === 0 ? <Empty>Nothing spent in this period yet.</Empty> : <TimeBars buckets={s.buckets} week={s.bucketSize === 'week'} today={data.today} average={s.bucketSize === 'week' ? s.dailyAverage * 7 : s.dailyAverage} hide={hide} />}
        </Card>

        <Card>
          <CardHeader title="Needs, wants and savings" subtitle="Where your money went, including what you moved to savings" />
          {s.spent + s.saved === 0 ? <Empty>No spending yet.</Empty> : <GroupBar byGroup={s.byGroup} total={s.spent + s.saved} hide={hide} />}
        </Card>

        <Card>
          <CardHeader title="Monthly budgets" subtitle="This month, by category"
            action={<Button size="sm" kind="outline" onClick={() => setEditBudgets(true)}>{bud.length ? 'Edit' : 'Set budgets'}</Button>} />
          {bud.length === 0 ? <Empty>Set a monthly limit for categories like Food or Fun. Walleft tracks it and warns you early.</Empty> : (
            <ul className="space-y-5">{bud.map((b) => <BudgetRow key={b.category.id} b={b} hide={hide} />)}</ul>
          )}
        </Card>

        <Card>
          <CardHeader title="By category" />
          {s.byCategory.length === 0 ? <Empty>No spending yet.</Empty> : (
            <ul className="space-y-4">
              {s.byCategory.map(({ category, amount }) => (
                <li key={category?.id ?? 'none'} className="flex items-center gap-3">
                  <CatIcon category={category} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{category?.name ?? 'Uncategorized'}</span>
                      <span className="num shrink-0 font-semibold">{m(amount)} <span className="font-normal text-zinc-400">{Math.round((amount / s.spent) * 100)}%</span></span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100">
                      <div className="anim-grow-x h-1.5 rounded-full" style={{ width: `${Math.max(2, (amount / s.byCategory[0].amount) * 100)}%`, background: BAR }} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Biggest expenses" />
          {s.top.length === 0 ? <Empty>None yet.</Empty> : (
            <ul className="-my-1 divide-y divide-zinc-100">
              {s.top.map((t) => {
                const c = data.categories.find((x) => x.id === t.categoryId)
                return (
                  <li key={t.id} className="flex items-center gap-3 py-2.5">
                    <CatIcon category={c} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.note || c?.name || 'Expense'}</span><span className="text-xs text-zinc-500">{c ? `${c.name} · ` : ''}{label(t.date, data.today)}</span></span>
                    <Money value={txnBase(t, data.rates)} hide={hide} className="shrink-0 text-sm font-semibold" />
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <BudgetSheet open={editBudgets} onClose={() => setEditBudgets(false)} data={data} />
    </div>
  )
}

const OPTIONS: { value: PeriodKind; label: string }[] = [
  { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'lastMonth', label: 'Last month' }, { value: '90d', label: '90 days' },
]

function Tile({ title, value, note }: { title: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4 md:p-5">
      <p className="text-[13px] text-zinc-500">{title}</p>
      <p className="num mt-1.5 whitespace-nowrap text-lg min-[380px]:text-xl font-semibold tracking-tight md:text-2xl">{value}</p>
      {note && <p className="mt-1 text-xs text-zinc-500">{note}</p>}
    </section>
  )
}

function GroupBar({ byGroup, total, hide }: { byGroup: Record<'need' | 'want' | 'savings', number>; total: number; hide: boolean }) {
  const keys = GROUPS.filter((g) => byGroup[g.key] > 0)
  return (
    <div>
      <div className="anim-grow-x flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={keys.map((g) => `${g.label} ${Math.round((byGroup[g.key] / total) * 100)}%`).join(', ')}>
        {keys.map((g) => <div key={g.key} title={`${g.label}: ${formatMoney(byGroup[g.key], 'PHP', { hide })}`} style={{ width: `${(byGroup[g.key] / total) * 100}%`, background: GROUP_COLOR[g.key] }} />)}
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-3">
        {GROUPS.map((g) => (
          <div key={g.key}>
            <dt className="flex items-center gap-1.5 text-[13px] text-zinc-500"><span className="h-2 w-2 rounded-full" style={{ background: GROUP_COLOR[g.key] }} />{g.label}</dt>
            <dd className="num mt-1 text-base font-semibold">{formatMoney(byGroup[g.key], 'PHP', { hide })}</dd>
            <dd className="text-xs text-zinc-500">{Math.round((byGroup[g.key] / total) * 100)}%</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function TimeBars({ buckets, week, today, average, hide }: { buckets: { from: string; to: string; amount: number }[]; week: boolean; today: string; average: number; hide: boolean }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 720, H = 200, top = 10, bottom = 24, padX = 4
  const max = Math.max(...buckets.map((b) => b.amount), average, 1)
  const slot = (W - 2 * padX) / buckets.length
  const bw = Math.max(3, Math.min(32, slot * 0.62))
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom)
  const every = Math.ceil(buckets.length / 7)
  const a = active !== null ? buckets[active] : null
  return (
    <div>
      <p className="mb-2 h-5 text-[13px] text-zinc-500" aria-live="polite">
        {a ? <><span className="num font-semibold text-zinc-900">{formatMoney(a.amount, 'PHP', { hide })}</span> · {week ? `${short(a.from)} – ${short(a.to)}` : label(a.from, today)}</> : <>Average <span className="num font-semibold text-zinc-900">{formatMoney(average, 'PHP', { hide })}</span> per {week ? 'week' : 'day'} (dashed line)</>}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full md:h-56" preserveAspectRatio="none" role="img" aria-label={`Spending ${week ? 'by week' : 'by day'}`} onMouseLeave={() => setActive(null)}>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="#e4e4e7" vectorEffect="non-scaling-stroke" />
        {buckets.map((b, i) => {
          const x = padX + i * slot + (slot - bw) / 2
          const h = y(0) - y(b.amount)
          const r = Math.min(4, h, bw / 2)
          return (
            <g key={b.from} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)} className="cursor-pointer">
              <rect x={padX + i * slot} y={top} width={slot} height={H - top - bottom} fill="transparent" />
              {b.amount > 0 && <path d={`M${x} ${y(0)}V${y(b.amount) + r}q0 -${r} ${r} -${r}H${x + bw - r}q${r} 0 ${r} ${r}V${y(0)}Z`} className="anim-bar" style={{ animationDelay: `${Math.min(i * 18, 400)}ms` }} fill={BAR} opacity={active === null || active === i ? 1 : 0.35} />}
              {b.from > today && <rect x={x} y={y(0) - 2} width={bw} height="2" rx="1" fill="#e4e4e7" />}
            </g>
          )
        })}
        {average > 0 && <line x1="0" x2={W} y1={y(average)} y2={y(average)} stroke="#71717a" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      </svg>
      <div className="relative mt-1 h-4 text-[11px] text-zinc-500">
        {buckets.map((b, i) => i % every === 0 && (
          <span key={b.from} className={`absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 ${(i / every) % 2 ? 'hidden sm:block' : ''}`} style={{ left: `${((padX + i * slot + slot / 2) / W) * 100}%` }}>{short(b.from)}</span>
        ))}
      </div>
    </div>
  )
}

function BudgetRow({ b, hide }: { b: BudgetStatus; hide: boolean }) {
  const pct = Math.round(b.share * 100)
  const color = b.state === 'over' ? '#dc2626' : b.state === 'warning' ? '#d97706' : BAR
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const Icon = b.state === 'ok' ? CircleCheck : AlertTriangle
  const status = b.state === 'over' ? `Over by ${m(b.spent - b.budget)}` : b.state === 'warning' ? (b.share >= 0.8 ? `${pct}% used` : `On pace for ${m(b.projected)}`) : `${m(b.budget - b.spent)} left`
  return (
    <li>
      <div className="flex items-center gap-3">
        <CatIcon category={b.category} size="sm" />
        <span className="flex-1 truncate text-sm font-medium">{b.category.name}</span>
        <span className="num text-sm"><Money value={b.spent} hide={hide} animate className="font-semibold" /> <span className="text-zinc-400">/ {m(b.budget)}</span></span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-zinc-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.category.name} budget`}>
        <div className="anim-grow-x h-1.5 rounded-full" style={{ width: `${Math.min(100, Math.max(2, pct))}%`, background: color }} />
      </div>
      <p className={`mt-1.5 flex items-center gap-1 text-xs ${b.state === 'over' ? 'text-red-600' : b.state === 'warning' ? 'text-amber-700' : 'text-zinc-500'}`}>
        <Icon className="h-3.5 w-3.5" />{status}<span className="text-zinc-400"> · {b.daysLeft} days left</span>
      </p>
    </li>
  )
}

function BudgetSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: Data }) {
  const cats = data.categories.filter((c) => c.group !== 'income')
  return (
    <Sheet open={open} onClose={onClose} title="Monthly budgets">
      <p className="mb-4 text-sm text-zinc-500">Set a monthly limit in pesos. Leave it blank for no limit.</p>
      <ul className="-mx-1 divide-y divide-zinc-100">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-1 py-2.5">
            <CatIcon category={c} />
            <span className="flex-1 text-sm font-medium">{c.name}</span>
            <input inputMode="decimal" aria-label={`${c.name} budget`} placeholder="No limit" defaultValue={c.monthlyBudget ? String(fromMinor(c.monthlyBudget)) : ''}
              className={`${inputCls} h-10 w-32 text-right`}
              onBlur={(e) => { const v = e.target.value.trim() ? toMinor(e.target.value) : 0; db.categories.update(c.id, { monthlyBudget: v > 0 ? v : undefined, updatedAt: Date.now() }) }} />
          </li>
        ))}
      </ul>
      <Button className="mt-5 w-full" onClick={onClose}>Done</Button>
    </Sheet>
  )
}
