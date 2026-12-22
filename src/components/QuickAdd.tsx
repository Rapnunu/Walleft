import { useEffect, useMemo, useState } from 'react'
import { addTxn, deleteTxn, updateTxn } from '../actions'
import { toast } from '../lib/toast'
import type { Data } from '../useData'
import { today } from '../lib/dates'
import { fromMinor, toMinor } from '../lib/money'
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

  useEffect(() => {
    if (!open) return
    const last = localStorage.getItem(LAST_ACCOUNT)
    const fallback = accounts.find((a) => a.id === last)?.id ?? accounts[0]?.id ?? ''
    if (editing) {
      setType(editing.type); setAmount(String(fromMinor(editing.amount))); setCategoryId(editing.categoryId)
      setAccountId(editing.accountId); setToAccountId(editing.toAccountId ?? ''); setToAmount(editing.toAmount ? String(fromMinor(editing.toAmount)) : '')
      setDate(editing.date); setNote(editing.note ?? ''); setRate(editing.fxRateToPhp ? String(editing.fxRateToPhp) : '')
    } else {
      setType(preset?.type ?? 'expense'); setAmount(preset?.amount ? String(fromMinor(preset.amount)) : ''); setCategoryId(preset?.categoryId)
      setAccountId(preset?.accountId ?? fallback); setToAccountId(preset?.toAccountId ?? ''); setToAmount('')
      setDate(today()); setNote(preset?.note ?? ''); setRate('')
    }
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const account = accounts.find((a) => a.id === accountId) ?? data.accounts.find((a) => a.id === accountId)
  // Until one is picked, default to another account in the same currency (or any other account).
  const others = type === 'transfer' && account ? accounts.filter((a) => a.id !== account.id) : []
  const toAccount = accounts.find((a) => a.id === toAccountId && a.id !== account?.id) ?? others.find((a) => a.currency === account?.currency) ?? others[0]
  const cross = type === 'transfer' && account && toAccount && account.currency !== toAccount.currency
  const foreign = account && account.currency !== 'PHP' && type !== 'transfer'
  const cats = useMemo(() => data.categories.filter((c) => (type === 'income' ? c.group === 'income' : c.group !== 'income')), [data.categories, type])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const minor = toMinor(amount)
    if (minor <= 0) return setError('Enter an amount above zero.')
    if (minor > 10_000_000_000) return setError('That amount looks too large.')
    if (!account) return setError('Add an account first.')
    if (type === 'transfer' && (!toAccount || toAccount.id === account.id)) return setError('Pick a different account to move money to.')
    if (type !== 'transfer' && !categoryId) return setError('Pick a category.')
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
    if (editing) { await updateTxn(editing.id, row); toast('Entry updated') }
    else {
      const matched = await addTxn(row)
      toast(matched ? `Saved and matched to ${matched}` : type === 'income' ? 'Income saved' : type === 'transfer' ? 'Transfer saved' : 'Expense saved')
    }
    localStorage.setItem(LAST_ACCOUNT, account.id)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit entry' : 'Add'}>
      {accounts.length === 0 ? (
        <p className="text-sm text-zinc-600">Add an account first, like Cash or GCash.</p>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Segmented value={type} onChange={(v) => { setType(v); setCategoryId(undefined) }} options={[
            { value: 'expense', label: 'Spent' }, { value: 'income', label: 'Received' }, { value: 'transfer', label: 'Move' },
          ]} />
          <div className="flex items-baseline gap-2 border-b border-zinc-200 pb-3 focus-within:border-zinc-900">
            <span className="text-3xl font-medium text-zinc-400">{account?.currency === 'PHP' ? '₱' : account?.currency}</span>
            <input autoFocus inputMode="decimal" aria-label="Amount" placeholder="0" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              className="num w-full bg-transparent text-[40px] font-semibold tracking-tight outline-none placeholder:text-zinc-300" />
          </div>

          {type !== 'transfer' && (
            <div className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <button type="button" key={c.id} onClick={() => setCategoryId(c.id)} aria-pressed={categoryId === c.id}
                  className={`inline-flex h-9 items-center gap-2 rounded-xl border pl-1.5 pr-3 text-[13px] font-medium transition ${categoryId === c.id ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'}`}>
                  <CatIcon category={c} size="sm" />{c.name}
                </button>
              ))}
            </div>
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
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex gap-2">
            {editing && <Button kind="outline" onClick={async () => { await deleteTxn(editing); toast('Entry deleted'); onClose() }} className="text-red-600">Delete</Button>}
            <Button type="submit" className="flex-1">Save</Button>
          </div>
        </form>
      )}
    </Sheet>
  )
}
