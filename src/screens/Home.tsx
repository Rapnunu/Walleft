import { useState } from 'react'
import { saveSettings } from '../db'
import type { Data } from '../useData'
import { addDays, label } from '../lib/dates'
import { forecast } from '../lib/forecast'
import { upcoming } from '../lib/schedule'
import { visibleTips, type Tip } from '../lib/tips'
import { Card, Money, Segmented } from '../components/ui'
import { ForecastChart } from '../components/ForecastChart'
import { formatMoney } from '../lib/money'

export function Home({ data, onTip, onPlan, onOccurrence }: { data: Data; onTip: (t: Tip) => void; onPlan: () => void; onOccurrence: (o: ReturnType<typeof upcoming>[number]) => void }) {
  const { safe, settings, today } = data
  const [revealed, setRevealed] = useState(false)
  const [horizon, setHorizon] = useState<'7' | '14' | '30'>('7')
  const hide = settings.hideBalances && !revealed
  const fc = forecast(data.total, data.plannedAndFuture, data.rates, today, Number(horizon))
  const next = upcoming(data.planned, today, addDays(today, 30)).slice(0, 3)
  const tips = settings.tipsEnabled ? visibleTips(data.tips, settings.dismissedTips, today) : []

  const dismiss = (t: Tip, forever: boolean) =>
    saveSettings({ dismissedTips: { ...settings.dismissedTips, [forever ? `kind:${t.kind}` : t.key]: forever ? 'forever' : today } })

  const over = safe.leftToday < 0
  return (
    <div className="space-y-4">
      <Card className="bg-gradient-to-br from-emerald-600 to-teal-600 text-white ring-0">
        <div className="flex items-start justify-between">
          <p className="text-sm font-medium text-emerald-50">Safe to spend today</p>
          {settings.hideBalances && (
            <button className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold" onClick={() => setRevealed(!revealed)}>{revealed ? 'Hide' : 'Show'}</button>
          )}
        </div>
        <p className={`num mt-1 text-5xl font-extrabold tracking-tight ${over ? 'text-amber-200' : ''}`}>
          {formatMoney(Math.max(safe.leftToday, 0), 'PHP', { hide })}
        </p>
        <p className="mt-2 text-sm text-emerald-50">
          {over
            ? <>You're {formatMoney(-safe.leftToday, 'PHP', { hide })} over today's {formatMoney(safe.dailyLimit, 'PHP', { hide })}.</>
            : safe.spentToday > 0
              ? <>Spent {formatMoney(safe.spentToday, 'PHP', { hide })} of {formatMoney(safe.dailyLimit, 'PHP', { hide })} today.</>
              : <>A day's share until {safe.nextIncome && settings.periodMode === 'income' ? `${safe.nextIncome.planned.name.toLowerCase()} on ${label(safe.nextIncome.date, today)}` : `the end of the week`}.</>}
        </p>
        <div className="mt-4 flex justify-between border-t border-white/20 pt-3 text-sm">
          <span>Total <Money value={data.total} hide={hide} className="font-bold" /></span>
          <span>Buffer <Money value={safe.buffer} hide={hide} className="font-bold" /></span>
        </div>
      </Card>

      {data.missingRates.length > 0 && (
        <Card className="bg-amber-50 text-sm text-amber-900 ring-amber-100">No exchange rate yet for {data.missingRates.join(', ')}, so those balances count as ₱0. Go online once or set a rate in Settings.</Card>
      )}

      {tips.map((t) => (
        <Card key={t.key} className={t.kind === 'shortfall' || t.kind === 'bill-short' ? 'ring-amber-200' : ''}>
          <p className="font-medium">💡 {hide ? t.text.replace(/₱[\d,.]+/g, '₱••••') : t.text}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <button className="rounded-full bg-emerald-600 px-4 py-2 font-semibold text-white" onClick={() => onTip(t)}>{t.actionLabel}</button>
            <button className="rounded-full px-3 py-2 text-slate-600 hover:bg-slate-100" onClick={() => dismiss(t, false)}>Not now</button>
            <button className="rounded-full px-3 py-2 text-slate-400 hover:bg-slate-100" onClick={() => dismiss(t, true)}>Don't show this again</button>
          </div>
        </Card>
      ))}

      <Card>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="font-bold">Forecast</h2>
          <div className="w-44"><Segmented value={horizon} onChange={setHorizon} options={[{ value: '7', label: '7d' }, { value: '14', label: '14d' }, { value: '30', label: '30d' }]} /></div>
        </div>
        <ForecastChart days={fc.days} buffer={safe.buffer} hide={hide} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">Coming up</h2>
          <button className="text-sm font-semibold text-emerald-700" onClick={onPlan}>See plan</button>
        </div>
        {next.length === 0 ? (
          <p className="py-2 text-sm text-slate-500">Nothing planned. Add your allowance and bills in Plan.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {next.map((o) => (
              <li key={o.planned.id + o.date}>
                <button className="flex w-full items-center justify-between py-3 text-left" onClick={() => onOccurrence(o)}>
                  <span>
                    <span className="font-medium">{o.planned.name}</span>
                    <span className={`block text-xs ${o.overdue ? 'text-rose-600' : 'text-slate-500'}`}>{o.overdue ? `Overdue since ${label(o.date, today)}` : label(o.date, today)}</span>
                  </span>
                  <Money value={o.planned.type === 'income' ? o.planned.amount : -o.planned.amount} currency={o.planned.currency} sign hide={hide}
                    className={`font-semibold ${o.planned.type === 'income' ? 'text-emerald-700' : ''}`} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
