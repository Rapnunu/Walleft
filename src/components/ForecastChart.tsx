import { useState } from 'react'
import type { ForecastDay } from '../lib/forecast'
import { formatMoney } from '../lib/money'
import { label, parts } from '../lib/dates'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const short = (d: string) => { const [, m, day] = parts(d); return `${MONTHS[m - 1]} ${day}` }

/** Projected balance per day, with the buffer as a dashed line. Hover or tap for a day's value. */
export function ForecastChart({ days, buffer, hide, today }: { days: ForecastDay[]; buffer: number; hide: boolean; today: string }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 600, H = 180, L = 6, R = 6, T = 12, B = 4
  const values = days.flatMap((d) => [d.balance, d.hopeful]).concat(buffer, 0)
  const max = Math.max(...values), min = Math.min(...values)
  const span = max - min || 1
  const x = (i: number) => L + (i / Math.max(1, days.length - 1)) * (W - L - R)
  const y = (v: number) => T + (1 - (v - min) / span) * (H - T - B)
  const line = (key: 'balance' | 'hopeful') => days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[key]).toFixed(1)}`).join('')
  const area = `${line('balance')}L${x(days.length - 1)} ${H - B}L${x(0)} ${H - B}Z`
  const hasHope = days.some((d) => d.hopeful !== d.balance)
  const low = days.reduce((m, d) => (d.balance < m.balance ? d : m), days[0])
  const shown = active !== null ? days[active] : null
  const ticks = [0, Math.floor((days.length - 1) / 2), days.length - 1]
  const m = (v: number) => formatMoney(v, 'PHP', { hide })

  return (
    <figure>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
        {shown ? (
          <p><span className="num font-semibold text-zinc-900">{m(shown.balance)}</span> <span className="text-zinc-500">projected {label(shown.date, today).toLowerCase() === 'today' ? 'today' : `on ${short(shown.date)}`}</span></p>
        ) : (
          <p className="text-zinc-500">Lowest point <span className={`num font-semibold ${low.balance < buffer ? 'text-red-600' : 'text-zinc-900'}`}>{m(low.balance)}</span> {label(low.date, today).toLowerCase() === 'today' ? 'today' : `on ${short(low.date)}`}</p>
        )}
        <p className="flex items-center gap-3 text-zinc-500">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-zinc-900" />Balance</span>
          {hasHope && <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-zinc-400" />With late or maybe income</span>}
          <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-amber-500" />Buffer</span>
        </p>
      </div>
      <svg key={days.length} viewBox={`0 0 ${W} ${H}`} className="anim-reveal h-44 w-full md:h-52" preserveAspectRatio="none" role="img" aria-label={`Projected balance; lowest ${m(low.balance)}`}
        onMouseLeave={() => setActive(null)}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (days.length - 1)); setActive(Math.max(0, Math.min(days.length - 1, i))) }}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (days.length - 1)); setActive(Math.max(0, Math.min(days.length - 1, i))) }}>
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#e4e4e7" vectorEffect="non-scaling-stroke" />
        {min < 0 && <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#fca5a5" vectorEffect="non-scaling-stroke" />}
        <path d={area} fill="#18181b" opacity="0.05" />
        <line x1={L} x2={W - R} y1={y(buffer)} y2={y(buffer)} stroke="#f59e0b" strokeDasharray="5 5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        {hasHope && <path d={line('hopeful')} fill="none" stroke="#a1a1aa" strokeWidth="1.5" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
        <path d={line('balance')} fill="none" stroke="#18181b" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {shown && active !== null && <line x1={x(active)} x2={x(active)} y1={T} y2={H - B} stroke="#a1a1aa" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="relative mt-1.5 h-4 text-[11px] text-zinc-500">
        {ticks.map((i) => (
          <span key={i} className={`absolute whitespace-nowrap ${i === 0 ? '' : i === days.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${(x(i) / W) * 100}%` }}>{short(days[i].date)}</span>
        ))}
      </div>
    </figure>
  )
}
