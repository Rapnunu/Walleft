import type { ForecastDay } from '../lib/forecast'
import { formatMoney } from '../lib/money'
import { label } from '../lib/dates'

/** Projected balance per day, with the buffer as a dashed line. */
export function ForecastChart({ days, buffer, hide }: { days: ForecastDay[]; buffer: number; hide: boolean }) {
  const W = 320, H = 120, P = 8
  const values = days.flatMap((d) => [d.balance, d.hopeful]).concat(buffer, 0)
  const max = Math.max(...values), min = Math.min(...values)
  const span = max - min || 1
  const x = (i: number) => P + (i / Math.max(1, days.length - 1)) * (W - 2 * P)
  const y = (v: number) => P + (1 - (v - min) / span) * (H - 2 * P)
  const line = (key: 'balance' | 'hopeful') => days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[key]).toFixed(1)}`).join('')
  const hasHope = days.some((d) => d.hopeful !== d.balance)
  const low = days.reduce((m, d) => (d.balance < m.balance ? d : m), days[0])
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" role="img" aria-label="Projected balance">
        <line x1={P} x2={W - P} y1={y(buffer)} y2={y(buffer)} stroke="#f59e0b" strokeDasharray="4 4" strokeWidth="1.2" />
        {min < 0 && <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="#e11d48" strokeWidth="1" />}
        {hasHope && <path d={line('hopeful')} fill="none" stroke="#a7f3d0" strokeWidth="2" strokeDasharray="3 3" />}
        <path d={line('balance')} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinejoin="round" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-slate-500">
        <span>Lowest: <b className={low.balance < buffer ? 'text-rose-600' : 'text-slate-700'}>{formatMoney(low.balance, 'PHP', { hide })}</b> {label(low.date)}</span>
        <span><span className="text-amber-500">- -</span> buffer {formatMoney(buffer, 'PHP', { hide })}</span>
      </figcaption>
    </figure>
  )
}
