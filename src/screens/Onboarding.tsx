import { useRef, useState } from 'react'
import { importJson } from '../lib/backup'
import { db, saveSettings, seedCategories, stamp } from '../db'
import { addDays, today } from '../lib/dates'
import { toMinor } from '../lib/money'
import type { Account, AccountType, Planned, Repeat } from '../lib/types'
import { Button, Card, Field, inputCls } from '../components/ui'
import { REPEAT_LABELS } from '../components/PlanForm'

interface Draft { name: string; type: AccountType; balance: string }

export function Onboarding() {
  const [step, setStep] = useState(0)
  const [accounts, setAccounts] = useState<Draft[]>([
    { name: 'Cash', type: 'cash', balance: '' },
    { name: 'GCash', type: 'ewallet', balance: '' },
  ])
  const [kind, setKind] = useState<'Allowance' | 'Salary' | 'Client pay'>('Allowance')
  const [amount, setAmount] = useState('')
  const [repeat, setRepeat] = useState<Repeat>('weekly')
  const [next, setNext] = useState(addDays(today(), 1))
  const [into, setInto] = useState(0)
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)

  async function finish(withIncome: boolean) {
    await seedCategories()
    const now = Date.now()
    // Keep each row's position so "Into" points at the right account even if some rows are blank.
    const rows = accounts.map((a, i) => (a.name.trim()
      ? { ...(stamp({ name: a.name.trim().slice(0, 40), type: a.type, currency: 'PHP', openingBalance: toMinor(a.balance || '0') }) as Account), createdAt: now + i, updatedAt: now + i }
      : null))
    await db.accounts.bulkAdd(rows.filter((r): r is Account => r !== null))
    if (withIncome && toMinor(amount) > 0 && rows[into]) {
      const cat = await db.categories.filter((c) => c.name === kind).first()
      await db.planned.add(stamp({
        name: kind, type: 'income', amount: toMinor(amount), currency: 'PHP', accountId: rows[into]!.id, categoryId: cat?.id,
        startDate: next, repeat, certainty: kind === 'Client pay' ? 'likely' : 'sure', handled: [],
      }) as Planned)
    }
    await saveSettings({ onboarded: true })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-5 p-5">
      <div className="text-center">
        <p className="text-5xl">👛</p>
        <h1 className="mt-2 text-3xl font-extrabold">Wallet</h1>
        <p className="text-slate-600">Know what you can spend today, and what next week looks like.</p>
      </div>

      {step === 0 && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">Where is your money right now?</h2>
          <p className="text-sm text-slate-500">Just nicknames and balances. Never enter account numbers or PINs.</p>
          {accounts.map((a, i) => (
            <div key={i} className="flex gap-2">
              <input className={inputCls} value={a.name} placeholder="Name" aria-label="Account name" onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className={`${inputCls} w-32`} inputMode="decimal" value={a.balance} placeholder="₱0" aria-label={`${a.name} balance`} onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, balance: e.target.value.replace(/[^0-9.]/g, '') } : x)))} />
            </div>
          ))}
          <div className="flex flex-wrap gap-2 text-sm">
            {[['Maya', 'ewallet'], ['Bank', 'bank'], ['Savings', 'savings']].map(([n, t]) => (
              <button key={n} className="rounded-full px-3 py-1.5 ring-1 ring-slate-200" onClick={() => setAccounts([...accounts, { name: n, type: t as AccountType, balance: '' }])}>+ {n}</button>
            ))}
          </div>
          <Button className="w-full" onClick={() => { const first = accounts.findIndex((a) => a.name.trim()); if (!accounts[into]?.name.trim()) setInto(first); setStep(1) }} disabled={!accounts.some((a) => a.name.trim())}>Next</Button>
          <button className="w-full text-sm font-semibold text-emerald-700" onClick={() => file.current?.click()}>Restore from a backup instead</button>
          {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</p>}
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            if (f.size > 20_000_000) return setError('That file is too large to be a Wallet backup.')
            try { await importJson(await f.text()); await saveSettings({ onboarded: true }) } catch (err) { setError((err as Error).message) }
          }} />
        </Card>
      )}

      {step === 1 && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">How do you get money?</h2>
          <div className="flex gap-2">
            {(['Allowance', 'Salary', 'Client pay'] as const).map((k) => (
              <button key={k} onClick={() => { setKind(k); setRepeat(k === 'Allowance' ? 'weekly' : k === 'Salary' ? 'semimonthly' : 'monthly') }}
                className={`flex-1 rounded-2xl px-3 py-2 text-sm font-semibold ring-1 ${kind === k ? 'bg-emerald-600 text-white ring-emerald-600' : 'ring-slate-200'}`}>{k}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₱)"><input inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
            <Field label="How often">
              <select className={inputCls} value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
                {Object.entries(REPEAT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Next one arrives"><input type="date" className={inputCls} value={next} onChange={(e) => setNext(e.target.value || today())} /></Field>
            <Field label="Into">
              <select className={inputCls} value={into} onChange={(e) => setInto(Number(e.target.value))}>
                {accounts.map((a, i) => a.name.trim() && <option key={i} value={i}>{a.name}</option>)}
              </select>
            </Field>
          </div>
          {kind === 'Client pay' && <p className="text-xs text-slate-500">Paid in dollars? Add a USD account later in Accounts and plan it there.</p>}
          <Button className="w-full" onClick={() => finish(true)} disabled={toMinor(amount) <= 0}>Start using Wallet</Button>
          <Button kind="ghost" className="w-full" onClick={() => finish(false)}>Skip for now</Button>
        </Card>
      )}
      <p className="text-center text-xs text-slate-400">Your data stays on this device. Wallet never asks for OTPs or bank logins.</p>
    </div>
  )
}
