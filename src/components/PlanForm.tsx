import { useEffect, useState } from 'react'
import { deletePlanned, savePlanned } from '../actions'
import { toast } from '../lib/toast'
import { useOnce } from '../lib/useOnce'
import type { Data } from '../useData'
import { label, today } from '../lib/dates'
import { fromMinor, toMinor } from '../lib/money'
import { nextPayday } from '../lib/schedule'
import type { Certainty, Planned, Repeat } from '../lib/types'
import { Button, Field, inputCls, Notice, Segmented, Sheet } from './ui'

export type PlanPreset = Partial<Pick<Planned, 'name' | 'amount' | 'currency' | 'accountId' | 'categoryId' | 'repeat' | 'startDate' | 'type'>>

export const REPEAT_LABELS: Record<Repeat, string> = {
  none: 'Once', weekly: 'Every week', biweekly: 'Every 2 weeks', semimonthly: '15th and 30th', monthly: 'Every month',
}

export function PlanForm({ open, onClose, data, editing, preset }: { open: boolean; onClose: () => void; data: Data; editing?: Planned; preset?: PlanPreset }) {
  const [type, setType] = useState<'income' | 'expense'>('expense')
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [startDate, setStartDate] = useState(today())
  const [repeat, setRepeat] = useState<Repeat>('none')
  const [endDate, setEndDate] = useState('')
  const [certainty, setCertainty] = useState<Certainty>('sure')
  const [error, setError] = useState('')
  const once = useOnce()

  useEffect(() => {
    if (!open) return
    const src = editing ?? preset ?? {}
    setType(src.type ?? 'expense'); setName(src.name ?? ''); setAmount(src.amount ? String(fromMinor(src.amount)) : '')
    setAccountId(src.accountId ?? data.accounts[0]?.id ?? ''); setCategoryId(src.categoryId ?? '')
    setStartDate(src.startDate ?? today()); setRepeat(src.repeat ?? 'none'); setEndDate(editing?.endDate ?? '')
    setCertainty(editing?.certainty ?? 'sure'); setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const account = data.accounts.find((a) => a.id === accountId)
  const firstDay = nextPayday(startDate)
  const cats = data.categories.filter((c) => (type === 'income' ? c.group === 'income' : c.group !== 'income'))

  async function save() {
    const minor = toMinor(amount)
    if (!name.trim()) return setError('Give it a name, like Allowance or Phone load.')
    if (minor <= 0) return setError('Enter an amount above zero.')
    if (!account) return setError('Pick an account.')
    if (endDate && endDate < startDate) return setError('The end date is before the start date.')
    await savePlanned({
      id: editing?.id, name: name.trim().slice(0, 80), type, amount: minor, currency: account.currency, accountId: account.id,
      categoryId: categoryId || undefined, startDate, repeat, endDate: endDate || undefined,
      certainty: type === 'income' ? certainty : 'sure', handled: editing?.handled ?? [],
    })
    toast(editing ? 'Plan updated' : 'Added to your plan')
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit planned item' : 'Plan ahead'}>
      <form onSubmit={(e) => { e.preventDefault(); once(save) }} className="space-y-4">
        <Segmented value={type} onChange={setType} options={[{ value: 'expense', label: 'Bill or expense' }, { value: 'income', label: 'Income' }]} />
        <Field label="Name"><input className={inputCls} value={name} maxLength={80} placeholder={type === 'income' ? 'Allowance' : 'Phone load'} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Amount (${account?.currency ?? 'PHP'})`}><input inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
          <Field label="Account">
            <select className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label={repeat === 'none' ? 'Date' : 'First date'}><input type="date" className={inputCls} value={startDate} onChange={(e) => setStartDate(e.target.value || today())} /></Field>
          <Field label="Repeats">
            <select className={inputCls} value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
              {Object.entries(REPEAT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
        {repeat === 'semimonthly' && firstDay !== startDate && <Notice>The first one will be on {label(firstDay)}, because this repeats on the 15th and 30th.</Notice>}
        <Field label="Category">
          <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">None</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {type === 'income' && (
          <Field label="How sure is this income?" hint="Maybe income (like an unconfirmed client payout) is left out of your daily limit.">
            <Segmented value={certainty} onChange={setCertainty} options={[{ value: 'sure', label: 'Sure' }, { value: 'likely', label: 'Likely' }, { value: 'maybe', label: 'Maybe' }]} />
          </Field>
        )}
        {repeat !== 'none' && (
          <Field label="Ends (optional)"><input type="date" className={inputCls} value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2">
          {editing && <Button kind="outline" className="text-red-600" onClick={async () => { await deletePlanned(editing.id); toast('Removed from your plan'); onClose() }}>Delete</Button>}
          <Button type="submit" className="flex-1">Save</Button>
        </div>
      </form>
    </Sheet>
  )
}
