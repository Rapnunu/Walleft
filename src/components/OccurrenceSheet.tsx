import { useEffect, useState } from 'react'
import { markDone, skip } from '../actions'
import { toast } from '../lib/toast'
import { useOnce } from '../lib/useOnce'
import type { Data } from '../useData'
import { label } from '../lib/dates'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import { isSimilar, type Occurrence } from '../lib/schedule'
import { Button, Field, inputCls, Sheet } from './ui'
import { REPEAT_LABELS } from './PlanForm'

export function OccurrenceSheet({ occ, onClose, onEdit, data }: { occ: Occurrence | null; onClose: () => void; onEdit: () => void; data: Data }) {
  const [amount, setAmount] = useState('')
  // Whether the rest is still coming. Until the person says, a clearly smaller amount means yes.
  const [keep, setKeep] = useState<boolean | null>(null)
  const once = useOnce()
  useEffect(() => { if (occ) { setAmount(String(fromMinor(occ.planned.amount))); setKeep(null) } }, [occ])
  if (!occ) return null
  const p = occ.planned
  const acct = data.accounts.find((a) => a.id === p.accountId)
  const minor = toMinor(amount)
  const rest = p.amount - minor
  const partly = minor > 0 && rest > 0
  const keepRest = partly && (keep ?? !isSimilar(minor, p.amount))
  const income = p.type === 'income'
  return (
    <Sheet open onClose={onClose} title={p.name}>
      <p className="text-sm text-zinc-500">
        {p.type === 'income' ? 'Income' : 'Expense'}, {REPEAT_LABELS[p.repeat].toLowerCase()}, {acct?.name ?? 'no account'}, {occ.overdue ? `was due ${label(occ.date)}` : label(occ.date)}
      </p>
      <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); once(async () => { if (minor > 0) { const { undo } = await markDone(occ, minor, { rate: data.rates[p.currency], keepRest }); toast(income ? 'Marked as received' : 'Marked as paid', undo); onClose() } }) }}>
        <Field label={`Actual amount (${p.currency})`} hint="Change it if the real amount was different.">
          <input inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        </Field>
        {partly && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-zinc-100 px-3.5 py-3 text-[13px] leading-relaxed text-zinc-700">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-emerald-600" checked={keepRest} onChange={(e) => setKeep(e.target.checked)} />
            <span><b>The other {formatMoney(rest, p.currency)} is still {income ? 'coming' : 'to be paid'}.</b> {income ? 'It stays on your plan and counts once you receive it.' : 'It stays on your plan, and your daily limit keeps holding money for it.'}</span>
          </label>
        )}
        <Button type="submit" className="w-full">{p.type === 'income' ? 'Mark as received' : 'Mark as paid'}</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button kind="outline" onClick={() => once(async () => { toast('Skipped this one', await skip(occ)); onClose() })}>Skip this one</Button>
          <Button kind="ghost" onClick={onEdit}>Edit plan</Button>
        </div>
      </form>
    </Sheet>
  )
}
