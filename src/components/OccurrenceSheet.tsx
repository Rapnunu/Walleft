import { useEffect, useState } from 'react'
import { markDone, skip } from '../actions'
import { toast } from '../lib/toast'
import type { Data } from '../useData'
import { label } from '../lib/dates'
import { fromMinor, toMinor } from '../lib/money'
import type { Occurrence } from '../lib/schedule'
import { Button, Field, inputCls, Sheet } from './ui'
import { REPEAT_LABELS } from './PlanForm'

export function OccurrenceSheet({ occ, onClose, onEdit, data }: { occ: Occurrence | null; onClose: () => void; onEdit: () => void; data: Data }) {
  const [amount, setAmount] = useState('')
  useEffect(() => { if (occ) setAmount(String(fromMinor(occ.planned.amount))) }, [occ])
  if (!occ) return null
  const p = occ.planned
  const acct = data.accounts.find((a) => a.id === p.accountId)
  return (
    <Sheet open onClose={onClose} title={p.name}>
      <p className="text-sm text-zinc-500">
        {p.type === 'income' ? 'Income' : 'Expense'} · {REPEAT_LABELS[p.repeat]} · {acct?.name ?? 'No account'} · {occ.overdue ? `was due ${label(occ.date)}` : label(occ.date)}
      </p>
      <form className="mt-4 space-y-4" onSubmit={async (e) => { e.preventDefault(); const m = toMinor(amount); if (m > 0) { await markDone(occ, m, data.rates[p.currency]); toast(p.type === 'income' ? 'Marked as received' : 'Marked as paid'); onClose() } }}>
        <Field label={`Actual amount (${p.currency})`} hint="Change it if the real amount was different.">
          <input inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        </Field>
        <Button type="submit" className="w-full">{p.type === 'income' ? 'Mark as received' : 'Mark as paid'}</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button kind="outline" onClick={async () => { await skip(occ); toast('Skipped this one'); onClose() }}>Skip this one</Button>
          <Button kind="ghost" onClick={onEdit}>Edit plan</Button>
        </div>
      </form>
    </Sheet>
  )
}
