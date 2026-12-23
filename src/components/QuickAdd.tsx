import { useEffect, useMemo, useState } from 'react'
import { addTxn, deleteTxn, updateTxn } from '../actions'
import { toast } from '../lib/toast'
import { useOnce } from '../lib/useOnce'
import type { Data } from '../useData'
import { label, today } from '../lib/dates'
import { formatMoney, fromMinor, toBase, toMinor } from '../lib/money'
import { drawsFrom } from '../lib/envelopes'
import { recentEntries } from '../lib/recent'
import { findPlannedGuess, findPlannedMatch, isSimilar } from '../lib/schedule'
import type { Txn, TxnType } from '../lib/types'
import { Button, Field, inputCls, Notice, Segmented, Sheet } from './ui'
import { CatIcon } from './icons'

export interface AddPreset {
  type?: TxnType
  amount?: number
  categoryId?: string
  accountId?: string
  toAccountId?: string
  note?: string
}

const LAST_ACCOUNT = 'wallet:lastAccount'

export function QuickAdd({ open, onClose, data, preset, editing }: { open: boolean; onClose: () => void; data: Data; preset?: AddPreset; editing?: Txn }) {
  const accounts = data.accounts.filter((a) => !a.archived)
  const [type, setType] = useState<TxnType>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<string | undefined>()
  const [accountId, setAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [toAmount, setToAmount] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const [rate, setRate] = useState('')
  const [error, setError] = useState('')
  const once = useOnce()
  const [useSavings, setUseSavings] = useState(false)
  // Whether this is for a planned item. Until the person says, only a clear match counts.
  const [linked, setLinked] = useState<boolean | null>(null)

  useEffect(() => {
    if (!open) return
    const last = localStorage.getItem(LAST_ACCOUNT)
    const fallback = (accounts.find((a) => a.id === last && a.type !== 'savings') ?? accounts.find((a) => a.type !== 'savings') ?? accounts[0])?.id ?? ''
    if (editing) {
      setType(editing.type); setAmount(String(fromMinor(editing.amount))); setCategoryId(editing.categoryId)
      setAccountId(editing.accountId); setToAccountId(editing.toAccountId ?? ''); setToAmount(editing.toAmount ? String(fromMinor(editing.toAmount)) : '')
      setDate(editing.date); setNote(editing.note ?? ''); setRate(editing.fxRateToPhp ? String(editing.fxRateToPhp) : '')
    } else {
      setType(preset?.type ?? 'expense'); setAmount(preset?.amount ? String(fromMinor(preset.amount)) : ''); setCategoryId(preset?.categoryId)
      setAccountId(preset?.accountId ?? fallback); setToAccountId(preset?.toAccountId ?? ''); setToAmount('')
      setDate(today()); setNote(preset?.note ?? ''); setRate('')
    }
    setError(''); setUseSavings(false); setLinked(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const account = accounts.find((a) => a.id === accountId) ?? data.accounts.find((a) => a.id === accountId)
  // Until one is picked, default to another account in the same currency (or any other account).
  const others = type === 'transfer' && account ? accounts.filter((a) => a.id !== account.id) : []
  const toAccount = accounts.find((a) => a.id === toAccountId && a.id !== account?.id) ?? others.find((a) => a.currency === account?.currency) ?? others[0]
  const cross = type === 'transfer' && account && toAccount && account.currency !== toAccount.currency
  const foreign = account && account.currency !== 'PHP' && type !== 'transfer'
  const cats = useMemo(() => data.categories.filter((c) => (type === 'income' ? c.group === 'income' : c.group !== 'income')), [data.categories, type])

  // Using some savings is fine up to the recommended amount; past that it needs a clear yes.
  const outOfSavings = !editing && account?.type === 'savings' && (type === 'expense' || (type === 'transfer' && toAccount?.type !== 'savings'))
  const taking = account ? toBase(toMinor(amount || '0'), account.currency, foreign ? Number(rate) || data.rates[account.currency] : data.rates[account.currency]) : 0
  const tooMuch = outOfSavings && (taking > data.advice.left || data.advice.left === 0)
  const envelope = type === 'expense' && account?.type !== 'savings' ? data.envelopes.find((e) => e.category.id === categoryId) : undefined
  // Undo the entry being edited, so its own amount isn't counted twice.
  const before = envelope ? envelope.left + (editing && editing.categoryId === categoryId && drawsFrom(envelope.category.envelope!, editing, data.today) ? toBase(editing.amount, editing.currency, editing.fxRateToPhp ?? data.rates[editing.currency]) : 0) : 0
  const after = before - (account ? toBase(toMinor(amount || '0'), account.currency, foreign ? Number(rate) || data.rates[account.currency] : undefined) : 0)
  const m = (v: number) => formatMoney(v, 'PHP', { hide: data.settings.hideBalances })

  const typed = toMinor(amount || '0')
  const entry = { type, amount: typed, currency: account?.currency ?? 'PHP', accountId: account?.id ?? '', categoryId, date }
  const match = !editing && typed > 0 ? findPlannedMatch(data.planned, entry) : null
  const guess = match ?? (!editing && typed > 0 ? findPlannedGuess(data.planned, entry, data.today) : null)
  const forPlan = guess !== null && (linked ?? match !== null)
  const rest = guess ? guess.planned.amount - typed : 0
  const keepRest = guess !== null && rest > 0 && !isSimilar(typed, guess.planned.amount)

  const again = useMemo(() => {
    const cats = new Set(data.categories.map((c) => c.id)), accts = new Set(data.accounts.filter((a) => !a.archived).map((a) => a.id))
    return recentEntries(data.txns.filter((t) => cats.has(t.categoryId ?? '') && accts.has(t.accountId)), type, data.today)
  }, [data.txns, data.categories, data.accounts, data.today, type])
  const offerAgain = !editing && !preset && again.length > 0
  function fill(t: Txn) {
    setAmount(String(fromMinor(t.amount))); setCategoryId(t.categoryId); setAccountId(t.accountId); setNote(t.note ?? ''); setRate(''); setLinked(null); setError('')
  }

  // Balance corrections and spending logged without a category can be edited as they are.
  const uncategorized = !!editing && !editing.categoryId && type === editing.type

  async function save() {
    const minor = toMinor(amount)
    if (minor <= 0) return setError('Enter an amount above zero.')
    if (minor > 10_000_000_000) return setError('That amount looks too large.')
    if (!account) return setError('Add an account first.')
    if (type === 'transfer' && (!toAccount || toAccount.id === account.id)) return setError('Pick a different account to move money to.')
    if (type !== 'transfer' && !categoryId && !uncategorized) return setError('Pick a category.')
    if (tooMuch && !useSavings) return setError('This is more of your savings than we recommend. Lower the amount, use another account, or tick the box.')
    const fx = foreign ? Number(rate) || data.rates[account.currency] : undefined
    const row = {
      date, type, amount: minor, currency: account.currency, accountId: account.id,
      toAccountId: type === 'transfer' ? toAccount!.id : undefined,
      toAmount: cross ? toMinor(toAmount) || undefined : undefined,
      categoryId: type === 'transfer' ? undefined : categoryId,
      note: note.trim().slice(0, 200) || undefined,
      fxRateToPhp: fx,
    }
    if (cross && !row.toAmount) return setError(`Enter how much ${toAccount!.name} received.`)
    if (editing) {
      const { unlinked } = await updateTxn(editing.id, row)
      toast(unlinked ? `Entry updated. ${unlinked} is back on your plan` : 'Entry updated')
    }
    else {
      const { matched, undo } = await addTxn(row, forPlan && guess ? { ...guess, keepRest } : null)
      toast(matched ? `Saved for ${matched}` : type === 'income' ? 'Income saved' : type === 'transfer' ? 'Transfer saved' : 'Expense saved', undo)
    }
    localStorage.setItem(LAST_ACCOUNT, account.id)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit entry' : 'Add'}>
      {accounts.length === 0 ? (
        <p className="text-sm text-zinc-600">Add an account first, like Cash or GCash.</p>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); once(save) }} className="space-y-4">
          <Segmented value={type} onChange={(v) => { setType(v); setCategoryId(undefined); setLinked(null) }} options={[
            { value: 'expense', label: 'Spent' }, { value: 'income', label: 'Received' }, { value: 'transfer', label: 'Move' },
          ]} />
          <div className="flex items-baseline gap-2 border-b border-zinc-200 pb-3 focus-within:border-zinc-900">
            <span className="text-3xl font-medium text-zinc-400">{account?.currency === 'PHP' ? '₱' : account?.currency}</span>
            <input autoFocus inputMode="decimal" aria-label="Amount" placeholder="0" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              className="num w-full bg-transparent text-[40px] font-semibold tracking-tight outline-none placeholder:text-zinc-300" />
          </div>

          {offerAgain && (
            <div>
              <p className="mb-2 text-[13px] font-medium text-zinc-700">Add again</p>
              <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
                {again.map((t) => {
                  const c = data.categories.find((x) => x.id === t.categoryId)
                  return (
                    <button type="button" key={t.id} onClick={() => fill(t)}
                      className="inline-flex h-10 max-w-[14rem] shrink-0 items-center gap-2 rounded-xl border border-zinc-200 bg-white pl-1.5 pr-3 text-[13px] font-medium text-zinc-700 transition hover:border-zinc-300">
                      <CatIcon category={c} size="sm" /><span className="truncate">{t.note || c?.name}</span><span className="num text-zinc-500">{formatMoney(t.amount, t.currency, { hide: data.settings.hideBalances })}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {type !== 'transfer' && (
            <div className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <button type="button" key={c.id} onClick={() => { setCategoryId(c.id); setLinked(null) }} aria-pressed={categoryId === c.id}
                  className={`inline-flex h-9 items-center gap-2 rounded-xl border pl-1.5 pr-3 text-[13px] font-medium transition ${categoryId === c.id ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'}`}>
                  <CatIcon category={c} size="sm" />{c.name}
                </button>
              ))}
            </div>
          )}

          {guess && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-zinc-100 px-3.5 py-3 text-[13px] leading-relaxed text-zinc-700">
              <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-zinc-900" checked={forPlan} onChange={(e) => setLinked(e.target.checked)} />
              <span>
                <b>This is for {guess.planned.name}</b> ({formatMoney(guess.planned.amount, guess.planned.currency)}, {guess.date < data.today ? 'was due' : 'due'} {label(guess.date, data.today).replace(/^(Today|Tomorrow|Yesterday)$/, (s) => s.toLowerCase())}).
                {forPlan && keepRest && <> The other {formatMoney(rest, guess.planned.currency)} stays on your plan.</>}
              </span>
            </label>
          )}
          {type === 'expense' && data.categories.find((c) => c.id === categoryId)?.group === 'savings' && (
            <Notice>Saving this money? Use Move and pick a savings account, so it stays in your total. Spent takes it out.</Notice>
          )}
          {envelope && (
            <Notice tone={after < 0 && after < before ? 'warning' : 'neutral'}>
              {after < 0 && after < before
                ? <>{envelope.category.name} envelope has {m(Math.max(0, before))}. The other {m(before > 0 ? -after : before - after)} will come from money you haven't set aside.</>
                : <>{envelope.category.name} envelope: {m(before)} now{after !== before && <>, {m(after)} after this</>}.</>}
            </Notice>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label={type === 'transfer' ? 'From' : type === 'income' ? 'Into' : 'From'}>
              <select className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            {type === 'transfer' ? (
              <Field label="To">
                <select className={inputCls} value={toAccount?.id ?? ''} onChange={(e) => setToAccountId(e.target.value)}>
                  <option value="">Choose…</option>
                  {accounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
            ) : (
              <Field label="Date">
                <input type="date" className={inputCls} value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value || today())} />
              </Field>
            )}
          </div>

          {cross && (
            <Field label={`Amount received in ${toAccount!.name} (${toAccount!.currency})`} hint="Use the amount that actually arrived, after fees and the provider's rate.">
              <input inputMode="decimal" className={inputCls} value={toAmount} onChange={(e) => setToAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
            </Field>
          )}
          {foreign && (
            <Field label={`Rate: ₱ per 1 ${account!.currency}`} hint={data.rates[account!.currency] ? `Latest saved rate: ₱${data.rates[account!.currency].toFixed(2)}. Leave blank to use it.` : 'No saved rate yet. Enter one or connect to the internet.'}>
              <input inputMode="decimal" className={inputCls} value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, ''))} />
            </Field>
          )}
          {type === 'transfer' && (
            <Field label="Date">
              <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value || today())} />
            </Field>
          )}
          <Field label="Note (optional)">
            <input className={inputCls} maxLength={200} value={note} placeholder={type === 'expense' ? 'e.g. Jeep to school' : ''} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {account && (type === 'expense' || type === 'transfer') && toMinor(amount) > (data.balances[account.id] ?? 0) - (editing && editing.accountId === account.id ? -editing.amount : 0) && (
            <Notice tone="warning">This is more than {account.name} has right now. Check the account, or save anyway.</Notice>
          )}
          {outOfSavings && !tooMuch && (
            <Notice>You can use up to {m(data.advice.left)} of your savings this month{taking > 0 && <>. After this, {m(data.advice.left - taking)} is left</>}.</Notice>
          )}
          {tooMuch && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-amber-50 px-3.5 py-3 text-[13px] leading-relaxed text-amber-900 ring-1 ring-amber-200/60">
              <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-zinc-900" checked={useSavings} onChange={(e) => { setUseSavings(e.target.checked); setError('') }} />
              <span><b>{data.advice.left > 0 ? `We recommend using at most ${m(data.advice.left)} of your savings this month.` : 'We recommend leaving your savings alone this month.'}</b> Tick this if you really need more.</span>
            </label>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex gap-2">
            {editing && <Button kind="outline" onClick={() => once(async () => { toast('Entry deleted', await deleteTxn(editing)); onClose() })} className="text-red-600">Delete</Button>}
            <Button type="submit" className="flex-1">Save</Button>
          </div>
        </form>
      )}
    </Sheet>
  )
}
