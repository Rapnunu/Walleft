import { useState } from 'react'
import { AlertTriangle, ArrowRight, Eye, EyeOff, Lightbulb } from 'lucide-react'
import { useCountUp } from '../components/motion'
import { saveSettings } from '../db'
import type { Data } from '../useData'
import { addDays, diffDays, label } from '../lib/dates'
import { forecast } from '../lib/forecast'
import { upcoming, type Occurrence } from '../lib/schedule'
import { visibleTips, type Tip } from '../lib/tips'
import { Button, Card, CardHeader, Money, Notice, Segmented } from '../components/ui'
import { ForecastChart } from '../components/ForecastChart'
import { CatIcon } from '../components/icons'
import { formatMoney } from '../lib/money'

const URGENT = new Set(['shortfall', 'bill-short', 'overspent', 'budget'])

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function Home({ data, onTip, onPlan, onOccurrence }: { data: Data; onTip: (t: Tip) => void; onPlan: () => void; onOccurrence: (o: Occurrence) => void }) {
  const { safe, settings, today } = data
  const [revealed, setRevealed] = useState(false)
  const [horizon, setHorizon] = useState<'7' | '14' | '30'>('14')
  const hide = settings.hideBalances && !revealed
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const fc = forecast(data.total, data.plannedAndFuture, data.rates, today, Number(horizon))
  const next = upcoming(data.planned, today, addDays(today, 30)).slice(0, 4)
  const tips = settings.tipsEnabled ? visibleTips(data.tips, settings.dismissedTips, today) : []
  const dismiss = (t: Tip, forever: boolean) =>
    saveSettings({ dismissedTips: { ...settings.dismissedTips, [forever ? `kind:${t.kind}` : t.key]: forever ? 'forever' : today } })

  const over = safe.leftToday < 0
  const shownLeft = useCountUp(Math.max(safe.leftToday, 0))
  const used = safe.dailyLimit > 0 ? Math.min(1, safe.spentToday / safe.dailyLimit) : safe.spentToday > 0 ? 1 : 0
  const incomeDays = safe.nextIncome ? diffDays(safe.nextIncome.date, today) : null
  const cat = (id?: string) => data.categories.find((c) => c.id === id)

  return (
    <div>
      <div className="mb-5 flex items-end justify-between gap-4 md:mb-7">
        <div>
          <p className="text-sm text-zinc-500">{greeting()}</p>
          <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">Here's your money today</h1>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5 lg:gap-5">
        <div className="space-y-4 lg:col-span-3 lg:space-y-5">
          <section className="rounded-3xl bg-zinc-950 p-6 text-white md:p-7">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-zinc-400">Safe to spend today</p>
              {settings.hideBalances && (
                <button onClick={() => setRevealed(!revealed)} className="-mr-2 rounded-full p-2 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label={revealed ? 'Hide amounts' : 'Show amounts'}>
                  {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              )}
            </div>
            <p className={`num mt-2 text-[44px] font-semibold leading-none tracking-tight md:text-[56px] ${over ? 'text-amber-300' : ''}`}>{m(shownLeft)}</p>
            <p className="mt-3 text-sm text-zinc-400">
              {over
                ? <>You're <span className="text-amber-300">{m(-safe.leftToday)}</span> over today's limit of {m(safe.dailyLimit)}.</>
                : <>{m(safe.spentToday)} spent of {m(safe.dailyLimit)} today</>}
            </p>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(used * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Today's limit used">
              <div className={`anim-grow-x h-full rounded-full transition-[width] duration-500 ${over ? 'bg-amber-300' : 'bg-white'}`} style={{ width: `${used * 100}%` }} />
            </div>
            <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-white/10 pt-5">
              <div><dt className="text-xs text-zinc-500">Total balance</dt><dd className="mt-1 text-[15px] font-semibold md:text-base"><Money value={data.total} hide={hide} animate /></dd></div>
              <div><dt className="text-xs text-zinc-500">Buffer</dt><dd className="mt-1 text-[15px] font-semibold md:text-base"><Money value={safe.buffer} hide={hide} animate /></dd></div>
              <div>
                <dt className="text-xs text-zinc-500">{settings.periodMode === 'weekly' || !safe.nextIncome ? 'Period ends' : 'Next income'}</dt>
                <dd className="mt-1 text-[15px] font-semibold md:text-base">
                  {settings.periodMode === 'income' && safe.nextIncome ? (incomeDays === 1 ? 'Tomorrow' : `In ${incomeDays} days`) : label(safe.periodEnd, today)}
                </dd>
              </div>
            </dl>
          </section>

          <Card>
            <CardHeader title="Forecast" subtitle="Total balance with planned income and bills"
              action={<Segmented className="w-40 shrink-0" value={horizon} onChange={setHorizon} options={[{ value: '7', label: '7D' }, { value: '14', label: '14D' }, { value: '30', label: '30D' }]} />} />
            <ForecastChart days={fc.days} buffer={safe.buffer} hide={hide} today={today} />
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2 lg:space-y-5">
          {data.missingRates.length > 0 && (
            <Notice tone="warning">No exchange rate yet for {data.missingRates.join(', ')}, so those balances count as ₱0. Go online once, or set a rate in Settings.</Notice>
          )}

          {tips.map((t) => {
            const urgent = URGENT.has(t.kind)
            return (
              <section key={t.key} className={`rounded-2xl border p-4 ${urgent ? 'border-amber-200 bg-amber-50/60' : 'border-zinc-200/80 bg-white'}`}>
                <div className="flex gap-3">
                  <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${urgent ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-700'}`}>
                    {urgent ? <AlertTriangle className="h-4 w-4" /> : <Lightbulb className="h-4 w-4" />}
                  </span>
                  <p className="text-sm leading-relaxed text-zinc-800">{hide ? maskAmounts(t.text) : t.text}</p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 pl-11">
                  <Button size="sm" onClick={() => onTip(t)}>{hide ? maskAmounts(t.actionLabel) : t.actionLabel}</Button>
                  <Button size="sm" kind="ghost" onClick={() => dismiss(t, false)}>Not now</Button>
                  <Button size="sm" kind="ghost" className="text-zinc-400" onClick={() => dismiss(t, true)}>Don't show again</Button>
                </div>
              </section>
            )
          })}

          <Card>
            <CardHeader title="Coming up" subtitle="Planned income and bills, next 30 days"
              action={<button className="inline-flex items-center gap-1 text-[13px] font-medium text-zinc-600 hover:text-zinc-900" onClick={onPlan}>See plan <ArrowRight className="h-3.5 w-3.5" /></button>} />
            {next.length === 0 ? (
              <p className="py-4 text-sm text-zinc-500">Nothing planned yet. Add your allowance, salary and bills in Plan.</p>
            ) : (
              <ul className="-mx-2">
                {next.map((o) => (
                  <li key={o.planned.id + o.date}>
                    <button className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-zinc-50" onClick={() => onOccurrence(o)}>
                      <CatIcon category={cat(o.planned.categoryId) ?? { name: '', group: o.planned.type === 'income' ? 'income' : 'need' }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{o.planned.name}</span>
                        <span className={`block text-xs ${o.overdue ? 'text-red-600' : 'text-zinc-500'}`}>{o.overdue ? `Overdue since ${label(o.date, today)}` : label(o.date, today)}</span>
                      </span>
                      <Money value={o.planned.type === 'income' ? o.planned.amount : -o.planned.amount} currency={o.planned.currency} sign hide={hide}
                        className={`text-sm font-semibold ${o.planned.type === 'income' ? 'text-emerald-600' : 'text-zinc-900'}`} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

/** Hides money amounts in a tip (any currency symbol followed by digits), keeping the symbol. */
function maskAmounts(text: string): string {
  return text.replace(/([^\s\d(]*[^\w\s(),.%])\s?\d[\d,.]*\d|([^\s\d(]*[^\w\s(),.%])\d/gu, (m) => `${m.replace(/\s?\d[\d,.]*$/, '')}••••`)
}
