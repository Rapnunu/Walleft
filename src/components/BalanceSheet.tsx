import { useState } from 'react'
import { addTxn } from '../actions'
import { useOnce } from '../lib/useOnce'
import type { Data } from '../useData'
import { addDays, label } from '../lib/dates'
import { formatMoney, toMinor } from '../lib/money'
import { explainsDifference } from '../lib/schedule'
import { toast } from '../lib/toast'
import { Button, Field, inputCls, Notice, Sheet } from './ui'

/**
 * Compare an account with the real thing, and record why they differ. The reason matters:
 * a balance that is off because rent was paid must also take rent off the plan, or the
 * daily limit would hold money for it a second time.
 */
export function BalanceSheet({ data, accountId, onPick, onClose }: { data: Data; accountId: string; onPick: (id: string) => void; onClose: () => void }) {
  const [actual, setActual] = useState('')
  const [reason, setReason] = useState<string | null>(null)
  const [categoryId, setCategoryId] = useState('')
  const once = useOnce()
  const accounts = data.accounts.filter((a) => !a.archived || a.id === accountId)
  const account = accounts.find((a) => a.id === accountId)
  if (!account) return null
  const m = (v: number) => formatMoney(v, account.currency, { hide: data.settings.hideBalances })
  const known = data.balances[account.id] ?? 0
  const entered = /\d/.test(actual)
  const diff = entered ? toMinor(actual) - known : 0
  const type = diff > 0 ? 'income' as const : 'expense' as const
  const plans = diff !== 0 ? explainsDifference(data.planned, type, account.id, Math.abs(diff), data.today) : []
  const chosen = reason ?? (plans.length ? 'plan:0' : diff < 0 && account.type !== 'savings' ? 'forgot' : 'fix')
  const cats = data.categories.filter((c) => (type === 'income' ? c.group === 'income' : c.group === 'need' || c.group === 'want'))

  async function save() {
    if (!entered) return
    if (diff === 0) { toast(`${account!.name} matches`); return onClose() }
    const row = { type, amount: Math.abs(diff), currency: account!.currency, accountId: account!.id, fxRateToPhp: data.rates[account!.currency] }
    const link = chosen.startsWith('plan:') ? plans[Number(chosen.slice(5))] : undefined
    const { undo } = link
      ? await addTxn({ ...row, date: data.today, note: link.planned.name, categoryId: link.planned.categoryId }, link)
      : chosen === 'forgot'
        // Dated yesterday, so forgotten spending doesn't use up today's limit.
        ? await addTxn({ ...row, date: addDays(data.today, -1), note: 'Not logged earlier', categoryId: categoryId || undefined }, null)
        : await addTxn({ ...row, date: data.today, note: 'Balance adjustment', adjustment: true }, null)
    toast(`${account!.name} now matches`, undo)
    onClose()
  }

  const option = (value: string, title: string, hint: string) => (
    <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed ${chosen === value ? 'border-zinc-900' : 'border-zinc-200'}`}>
      <input type="radio" name="reason" className="mt-1 h-4 w-4 shrink-0 accent-emerald-600" checked={chosen === value} onChange={() => setReason(value)} />
      <span><b className="block text-sm font-medium text-zinc-900">{title}</b><span className="text-zinc-500">{hint}</span></span>
    </label>
  )

  return (
    <Sheet open onClose={onClose} title="Check a balance">
      <form onSubmit={(e) => { e.preventDefault(); once(save) }} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Account">
            <select className={inputCls} value={account.id} onChange={(e) => { onPick(e.target.value); setActual(''); setReason(null) }}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="Real balance now">
            <input autoFocus inputMode="decimal" className={`${inputCls} num`} value={actual} placeholder="0" onChange={(e) => { setActual(e.target.value.replace(/[^0-9.-]/g, '')); setReason(null) }} />
          </Field>
        </div>
        <Notice tone={diff !== 0 ? 'warning' : entered ? 'success' : 'neutral'}>
          Walleft has {m(known)}.{entered && (diff === 0 ? ' It matches.' : ` You have ${m(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'}.`)}
        </Notice>
        {diff !== 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[13px] font-medium text-zinc-700">What happened?</legend>
            {plans.map((p, i) => option(`plan:${i}`, `${p.planned.name} was ${type === 'income' ? 'received' : 'paid'}`, `Planned for ${label(p.date, data.today).replace(/^(Today|Tomorrow|Yesterday)$/, (s) => s.toLowerCase())}. This also takes it off your plan.`))}
            {option('forgot', type === 'income' ? "Income I didn't log" : "Spending I didn't log", type === 'income' ? 'Counts as money received.' : 'Counts toward your usual spending, not today\'s limit.')}
            {chosen === 'forgot' && (
              <select className={inputCls} value={categoryId} aria-label="Category" onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Not sure which category</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            {option('fix', 'Something else', 'Corrects the balance without counting it as spending or income.')}
          </fieldset>
        )}
        <Button type="submit" className="w-full" disabled={!entered}>{diff === 0 ? 'Done' : 'Match my real balance'}</Button>
      </form>
    </Sheet>
  )
}
