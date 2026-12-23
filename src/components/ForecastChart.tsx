import { useState } from 'react'
import type { ForecastDay } from '../lib/forecast'
import { formatMoney } from '../lib/money'
import { label, parts, weekday } from '../lib/dates'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const short = (d: string) => { const [, m, day] = parts(d); return `${MONTHS[m - 1]} ${day}` }

/**
 * Projected balance per day. Paydays point up, bills point down, and the lowest day is
 * marked, because running low before an income matters more than the final balance.
 */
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
  const lowAt = days.indexOf(low)
  const rescue = days.slice(lowAt + 1).find((d) => d.income > 0)
  const rescueName = rescue?.items.find((o) => o.planned.type === 'income')?.planned.name
  const state = low.balance < 0 ? 'out' : low.balance < buffer ? 'low' : 'ok'
  const week = days.length <= 7
  const ticks = week ? days.map((_, i) => i) : [0, 1, 2, 3, 4].map((k) => Math.round((k * (days.length - 1)) / 4))
  const at = (i: number, v: number) => ({ left: `${(x(i) / W) * 100}%`, top: `${(y(v) / H) * 100}%` })
  const on = (d: string) => { const l = label(d, today); return l === 'Today' || l === 'Tomorrow' ? l.toLowerCase() : `on ${WEEKDAYS[weekday(d)]}, ${short(d)}` }
  const pick = (e: React.MouseEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (days.length - 1)); setActive(Math.max(0, Math.min(days.length - 1, i))) }
  const m = (v: number) => formatMoney(v, 'PHP', { hide })

  return (
    <figure>
      <div className="mb-3 min-h-[3.25rem]" aria-live="polite">
        {shown ? (
          <>
            <p className="text-[15px] text-zinc-600"><b className={`num font-semibold ${shown.balance < 0 ? 'text-red-600' : 'text-zinc-900'}`}>{m(shown.balance)}</b> expected {on(shown.date)}</p>
            <p className="mt-0.5 truncate text-[13px] text-zinc-500">{shown.items.length ? shown.items.map((o) => `${o.planned.name} ${formatMoney(o.planned.type === 'income' ? o.planned.amount : -o.planned.amount, o.planned.currency, { hide, sign: true })}`).join(', ') : 'No planned income or bills'}</p>
          </>
        ) : (
          <>
            <p className={`text-[15px] ${state === 'out' ? 'text-red-600' : state === 'low' ? 'text-amber-700' : 'text-zinc-600'}`}>
              {state === 'out' ? <>You run out {on(low.date)}, <b className="num font-semibold">{m(-low.balance)}</b> short</>
                : state === 'low' ? <>Money gets low {on(low.date)}: <b className="num font-semibold">{m(low.balance)}</b></>
                  : <>Lowest <b className="num font-semibold text-zinc-900">{m(low.balance)}</b> {on(low.date)}</>}
            </p>
            <p className="mt-0.5 text-[13px] text-zinc-500">{rescue && rescueName ? `${rescueName} arrives ${on(rescue.date)}.` : state === 'ok' ? `Above your ${m(buffer)} buffer the whole time.` : 'No income is expected after that in this view.'}</p>
          </>
        )}
      </div>
      <div className="relative">
      <svg key={days.length} viewBox={`0 0 ${W} ${H}`} className="anim-reveal h-44 w-full md:h-52" preserveAspectRatio="none" role="img"
        aria-label={`Expected balance. Lowest ${m(low.balance)} ${on(low.date)}. ${days.filter((d) => d.income > 0).length} days with income, ${days.filter((d) => d.bills > 0).length} with bills.`}
        onMouseLeave={() => setActive(null)} onMouseMove={pick} onClick={pick}>
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#e4e4e7" vectorEffect="non-scaling-stroke" />
        {min < 0 && <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#fca5a5" vectorEffect="non-scaling-stroke" />}
        <path d={area} fill="#18181b" opacity="0.05" />
        <line x1={L} x2={W - R} y1={y(buffer)} y2={y(buffer)} stroke="#f59e0b" strokeDasharray="5 5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        {hasHope && <path d={line('hopeful')} fill="none" stroke="#a1a1aa" strokeWidth="1.5" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
        <path d={line('balance')} fill="none" stroke="#18181b" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {shown && active !== null && <line x1={x(active)} x2={x(active)} y1={T} y2={H - B} stroke="#a1a1aa" vectorEffect="non-scaling-stroke" />}
      </svg>
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {days.map((d, i) => (
            <span key={d.date}>
              {d.income > 0 && <span className="absolute -translate-x-1/2 border-x-[5px] border-b-[7px] border-x-transparent border-b-emerald-600" style={{ ...at(i, d.balance), marginTop: -13 }} />}
              {d.bills > 0 && <span className="absolute -translate-x-1/2 border-x-[5px] border-t-[7px] border-x-transparent border-t-zinc-900" style={{ ...at(i, d.balance), marginTop: 6 }} />}
            </span>
          ))}
          <span className={`absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1 ${state === 'out' ? 'bg-red-600 ring-red-600' : state === 'low' ? 'bg-amber-500 ring-amber-500' : 'bg-zinc-900 ring-zinc-900'}`} style={at(lowAt, low.balance)} />
        </div>
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] text-zinc-500">
        {ticks.map((i) => (
          <span key={i} className={`absolute whitespace-nowrap ${i === 0 ? '' : i === days.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${(x(i) / W) * 100}%` }}>{i === 0 ? 'Today' : week ? WEEKDAYS[weekday(days[i].date)] : short(days[i].date)}</span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-zinc-900" />Lowest day</span>
        <span className="flex items-center gap-1.5"><span className="border-x-[5px] border-b-[7px] border-x-transparent border-b-emerald-600" />Income</span>
        <span className="flex items-center gap-1.5"><span className="border-x-[5px] border-t-[7px] border-x-transparent border-t-zinc-900" />Bill</span>
        <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-amber-500" />Buffer</span>
        {hasHope && <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dotted border-zinc-400" />If late or maybe income comes</span>}
      </div>
    </figure>
  )
}
