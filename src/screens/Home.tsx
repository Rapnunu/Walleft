import { useState } from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import { useCountUp } from '../components/motion'
import { saveSettings } from '../db'
import type { Data } from '../useData'
import { addDays, diffDays, label } from '../lib/dates'
import { upcoming, type Occurrence } from '../lib/schedule'
import { visibleTips, type Tip } from '../lib/tips'
import { Button, Card, CardHeader, Money, Notice, Segmented } from '../components/ui'
import { ForecastChart } from '../components/ForecastChart'
import { formatMoney } from '../lib/money'

const link = 'font-semibold text-emerald-600 underline underline-offset-2 hover:text-emerald-700'

const URGENT = new Set(['shortfall', 'bill-short', 'overspent', 'envelope', 'budget'])

/** Long amounts step down a size so they never run off a phone. */
const heroSize = (text: string) => (text.length <= 7 ? 'text-[70px] min-[380px]:text-[80px] md:text-[112px]' : text.length <= 10 ? 'text-[56px] md:text-[88px]' : 'text-[40px] md:text-[64px]')

export function Home({ data, onTip, onPlan, onEnvelopes, onOccurrence }: { data: Data; onTip: (t: Tip) => void; onPlan: () => void; onEnvelopes: () => void; onOccurrence: (o: Occurrence) => void }) {
  const { safe, settings, today } = data
  const [revealed, setRevealed] = useState(false)
  const [horizon, setHorizon] = useState<'7' | '14' | '30'>('14')
  const hide = settings.hideBalances && !revealed
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const fc = data.outlook(Number(horizon))
  const next = upcoming(data.planned, today, addDays(today, 30)).slice(0, 4)
  const tips = settings.tipsEnabled ? visibleTips(data.tips.filter((t) => t.kind !== 'late'), settings.dismissedTips, today) : []
  // Late income changes the limit itself, so it is shown with the limit and can't be dismissed.
  const late = data.tips.find((t) => t.kind === 'late')
  const dismiss = (t: Tip, forever: boolean) =>
    saveSettings({ dismissedTips: { ...settings.dismissedTips, [forever ? `kind:${t.kind}` : t.key]: forever ? 'forever' : today } })

  const over = safe.leftToday < 0
  const shownLeft = useCountUp(Math.max(safe.leftToday, 0))
  const used = safe.dailyLimit > 0 ? Math.min(1, safe.spentToday / safe.dailyLimit) : safe.spentToday > 0 ? 1 : 0
  const incomeDays = safe.nextIncome ? diffDays(safe.nextIncome.date, today) : null

  return (
    <div>
      <div className="grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-10">
          <section>
            <div className="flex h-9 items-center justify-between">
              <h1 className="text-[17px] font-semibold">Most you can spend today</h1>
              {settings.hideBalances && (
                <button onClick={() => setRevealed(!revealed)} className="-mr-2 p-2 text-zinc-500 hover:text-zinc-900" aria-label={revealed ? 'Hide amounts' : 'Show amounts'}>
                  {revealed ? <EyeOff className="h-5 w-5" strokeWidth={1.75} /> : <Eye className="h-5 w-5" strokeWidth={1.75} />}
                </button>
              )}
            </div>
            <p className={`num mt-1 font-semibold leading-none tracking-[-0.03em] ${heroSize(m(Math.max(safe.leftToday, 0)))} ${over ? 'text-red-600' : ''}`}>{m(shownLeft)}</p>
            <p className="mt-4 text-[15px] leading-relaxed text-zinc-600">
              {over
                ? <>You're <b className="font-semibold text-red-600">{m(-safe.leftToday)}</b> over today's limit of {m(safe.dailyLimit)}.</>
                : safe.spentToday > 0 ? <>{m(safe.spentToday)} spent of {m(safe.dailyLimit)} today.</> : safe.dailyLimit > 0 ? <>Nothing spent from it yet today.</> : <>You have no free money right now. The steps below show why.</>}
              {safe.spentFromEnvelopes > 0 && <> {safe.spentToday > 0 ? 'Another' : 'You spent'} {m(safe.spentFromEnvelopes)} {safe.spentToday > 0 ? 'came from' : 'from'} your envelopes.</>}
            </p>
            {used > 0 && (
              <div className="mt-4 h-1 bg-zinc-200" role="progressbar" aria-valuenow={Math.round(used * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Today's limit used">
                <div className={`h-full transition-[width] duration-500 ${over ? 'bg-red-600' : 'bg-zinc-900'}`} style={{ width: `${used * 100}%` }} />
              </div>
            )}
            {late && (
              <p className="mt-3 text-[15px] leading-relaxed text-zinc-600">{hide ? maskAmounts(late.text) : late.text} <button onClick={() => onTip(late)} className={link}>{late.actionLabel}</button></p>
            )}
            {!safe.nextIncome && !late && settings.periodMode === 'income' && (
              <p className="mt-3 text-[15px] leading-relaxed text-zinc-600">No sure income is planned, so your money is spread over the next 30 days. <button onClick={onPlan} className={link}>Plan income</button></p>
            )}
            {safe.extra > 0 && safe.nextIncome && settings.periodMode === 'income' && (
              <p className="mt-3 text-[15px] leading-relaxed text-zinc-600">Stay within this and about <b className="num font-semibold text-zinc-900">{m(safe.extra)}</b> is still spare a month from now. <button onClick={onEnvelopes} className={link}>Save some of it</button></p>
            )}
            <dl className="mt-7 divide-y divide-zinc-200 border-y border-zinc-200 text-[15px]">
              <div className="flex justify-between gap-4 py-2.5"><dt className="text-zinc-600">{settings.periodMode === 'weekly' ? 'Period ends' : safe.nextIncome ? 'Next income' : 'Has to last until'}</dt>
                <dd className="font-semibold">
                  {settings.periodMode === 'income' && safe.nextIncome ? (incomeDays === 1 ? 'Tomorrow' : `In ${incomeDays} days`) : label(safe.periodEnd, today)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5"><dt className="text-zinc-600">In envelopes</dt><dd className="font-semibold"><Money value={data.inEnvelopes} hide={hide} /></dd></div>
              <div className="flex justify-between gap-4 py-2.5"><dt className="text-zinc-600">Savings, not counted above</dt><dd className="font-semibold"><Money value={data.savings} hide={hide} /></dd></div>
              <Breakdown data={data} m={m} />
            </dl>
          </section>

          <Card>
            <CardHeader title="Forecast" subtitle={`${m(data.everyday)} now, with your plans and about ${m(data.usual ?? safe.dailyLimit)} a day of spending`}
              action={<Segmented className="w-44 shrink-0" value={horizon} onChange={setHorizon} options={[{ value: '7', label: '7 days' }, { value: '14', label: '14' }, { value: '30', label: '30' }]} />} />
            <ForecastChart days={fc.days} buffer={safe.buffer} hide={hide} today={today} />
          </Card>
        </div>

        <div className="space-y-10">
          {data.missingRates.length > 0 && (
            <Notice tone="warning">No exchange rate yet for {data.missingRates.join(', ')}, so those balances count as ₱0. Go online once, or set a rate in Settings.</Notice>
          )}

          {data.everyday === 0 && data.savings > 0 && (
            <Notice>All your money is in savings accounts, which Walleft never counts as money to spend. If one of them is for everyday use, change its type in Accounts.</Notice>
          )}

          {tips.length > 0 && <div className="space-y-3">{tips.map((t) => {
            const urgent = URGENT.has(t.kind)
            return (
              <section key={t.key} className={`rounded-xl p-4 ${urgent ? 'bg-amber-100' : 'bg-zinc-100'}`}>
                <p className="text-[15px] leading-relaxed">{hide ? maskAmounts(t.text) : t.text}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => onTip(t)}>{hide ? maskAmounts(t.actionLabel) : t.actionLabel}</Button>
                  <Button size="sm" kind="ghost" onClick={() => dismiss(t, false)}>Not now</Button>
                  <Button size="sm" kind="ghost" onClick={() => dismiss(t, true)}>Don't show again</Button>
                </div>
              </section>
            )
          })}</div>}

          <Card>
            <CardHeader title="Coming up" action={<button className={`shrink-0 text-sm ${link}`} onClick={onPlan}>See plan</button>} />
            {next.length === 0 ? (
              <p className="py-4 text-sm text-zinc-500">Nothing planned yet. Add your allowance, salary and bills in Plan.</p>
            ) : (
              <ul className="divide-y divide-zinc-200">
                {next.map((o) => (
                  <li key={o.planned.id + o.date}>
                    <button className="group flex w-full items-baseline gap-3 py-3 text-left text-[15px]" onClick={() => onOccurrence(o)}>
                      <span className={`w-[5.25rem] shrink-0 text-sm ${o.overdue ? 'text-red-600' : 'text-zinc-500'}`}>{label(o.date, today)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate group-hover:underline">{o.planned.name}</span>
                        {o.overdue && <span className="block text-sm text-red-600">Overdue</span>}
                      </span>
                      <Money value={o.planned.type === 'income' ? o.planned.amount : -o.planned.amount} currency={o.planned.currency} sign hide={hide}
                        className={`font-semibold ${o.planned.type === 'income' ? 'text-emerald-600' : ''}`} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <EnvelopesCard data={data} m={m} onOpen={onEnvelopes} />
        </div>
      </div>
    </div>
  )
}

/** Shows the steps behind the daily limit. */
function Breakdown({ data, m }: { data: Data; m: (v: number) => string }) {
  const { safe } = data
  const p = safe.parts
  const rows: [string, string][] = [
    ['Cash, e-wallets and banks', m(p.everyday)],
    ...(p.envelopes > 0 ? [['Set aside in envelopes', `− ${m(p.envelopes)}`] as [string, string]] : []),
    ...(p.bills > 0 ? [[`Bills ${data.settings.periodMode === 'weekly' ? 'this week' : safe.nextIncome ? 'before your next income' : 'in the next 30 days'}`, `− ${m(p.bills)}`] as [string, string]] : []),
    ['Buffer for needs', `− ${m(safe.buffer)}`],
    ['Free money', m(p.spendable)],
    ...(safe.ahead ? [[`Left by ${label(safe.ahead.date, data.today)}, after later income and bills`, m(safe.ahead.spendable)] as [string, string]] : []),
    [safe.ahead ? `Split over the ${safe.ahead.days} days until then` : safe.capped ? 'Kept near what you normally spend a day' : `Split over ${safe.days} day${safe.days === 1 ? '' : 's'}`, `${m(safe.dailyLimit)} a day`],
  ]
  return (
    <details className="group text-[15px]">
      <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-zinc-600 hover:text-zinc-900 [&::-webkit-details-marker]:hidden">How this is worked out <ChevronDown className="h-4 w-4 group-open:rotate-180" /></summary>
      <dl className="pb-3">
        {rows.map(([k, v], i) => {
          const total = k === 'Free money' || i === rows.length - 1
          return <div key={k} className={`flex justify-between gap-6 py-1.5 ${total ? 'border-t border-zinc-900 font-semibold' : 'text-zinc-600'}`}><dt>{k}</dt><dd className="num shrink-0">{v}</dd></div>
        })}
      </dl>
    </details>
  )
}

function EnvelopesCard({ data, m, onOpen }: { data: Data; m: (v: number) => string; onOpen: () => void }) {
  const list = data.envelopes
  return (
    <Card>
      <CardHeader title="Envelopes" subtitle={list.length === 0 ? 'Hold money for bills, medical, transport and more' : data.unassigned < 0 ? 'You set aside more than you have' : `${m(data.unassigned)} not set aside yet`}
        action={<button className={`shrink-0 text-sm ${link}`} onClick={onOpen}>{list.length ? 'See all' : 'Set up'}</button>} />
      {list.length > 0 && (
        <ul className="divide-y divide-zinc-200 text-[15px]">
          {list.slice(0, 6).map((e) => (
            <li key={e.category.id} className="flex items-baseline justify-between gap-3 py-3">
              <span className="truncate">{e.category.name}</span>
              <span className={`num shrink-0 font-semibold ${e.left < 0 ? 'text-red-600' : ''}`}>{e.left < 0 ? `${m(-e.left)} over` : m(e.left)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Hides money amounts in a tip (any currency symbol followed by digits), keeping the symbol. */
function maskAmounts(text: string): string {
  return text.replace(/([^\s\d(]*[^\w\s(),.%])\s?\d[\d,.]*\d|([^\s\d(]*[^\w\s(),.%])\d/gu, (m) => `${m.replace(/\s?\d[\d,.]*$/, '')}••••`)
}
