import { useRef, useState } from 'react'
import { importJson } from '../lib/backup'
import { db, saveSettings, seedCategories, stamp } from '../db'
import { addDays, label, today } from '../lib/dates'
import { nextPayday } from '../lib/schedule'
import { toMinor } from '../lib/money'
import { useOnce } from '../lib/useOnce'
import type { Account, AccountType, Planned, Repeat } from '../lib/types'
import { ArrowLeft, Plus } from 'lucide-react'
import { cloudConfigured } from '../cloud/neon'
import { startDemo } from '../lib/demo'
import { Button, Card, Field, Notice, Segmented, inputCls } from '../components/ui'
import { Logo } from '../components/icons'
import { REPEAT_LABELS } from '../components/PlanForm'

interface Draft { name: string; type: AccountType; balance: string }

const alt = 'py-1.5 text-left text-emerald-600 underline underline-offset-2 hover:text-emerald-700'

export function Onboarding({ onSignIn }: { onSignIn?: () => void }) {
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
  const once = useOnce()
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

  const step0Next = () => { const first = accounts.findIndex((a) => a.name.trim()); if (!accounts[into]?.name.trim()) setInto(first); setStep(1) }

  return (
    <div className="flex min-h-full flex-col bg-white">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 md:px-8">
        <Logo />
        <span className="text-[13px] text-zinc-500">Step {step + 1} of 2</span>
      </header>
      <div className="mx-auto grid w-full max-w-5xl flex-1 items-start gap-16 px-5 pb-10 pt-4 md:grid-cols-2 md:pt-16 md:px-8">
        <div className="hidden md:block">
          <h1 className="text-[44px] font-semibold leading-[1.08] tracking-[-0.03em]">Know what you can spend today, and what next week looks like.</h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-zinc-600">Walleft takes the money you have, holds back what is already spoken for, and splits the rest until your next income.</p>
          <dl className="mt-8 max-w-md text-[15px]">
            <div className="flex justify-between border-b border-zinc-900 pb-2 font-semibold"><dt>For example</dt><dd /></div>
            {[['Cash and GCash', '₱6,500'], ['Rent, due before your next pay', '− ₱3,500'], ['Buffer for needs', '− ₱500'], ['Left for 10 days', '₱2,500']].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-zinc-200 py-2 text-zinc-600"><dt>{k}</dt><dd className="num">{v}</dd></div>
            ))}
            <div className="flex items-baseline justify-between pt-3 font-semibold"><dt>Most you can spend today</dt><dd className="num text-3xl tracking-[-0.03em]">₱250</dd></div>
          </dl>
        </div>

        <div className="w-full">
          <div className="mb-5 md:hidden">
            <h1 className="text-[28px] font-semibold leading-tight">Know what you can spend today.</h1>
            <p className="mt-1 text-sm text-zinc-500">Set up takes about a minute.</p>
          </div>

          {step === 0 && (
            <Card className="space-y-5">
              <div>
                <h2 className="text-xl font-semibold">Where is your money right now?</h2>
                <p className="mt-1 text-sm text-zinc-600">Just nicknames and balances. Never enter account numbers or PINs.</p>
              </div>
              <div className="space-y-2.5">
                {accounts.map((a, i) => (
                  <div key={i} className="flex gap-2">
                    <input className={`${inputCls} min-w-0 flex-1`} value={a.name} placeholder="Name" aria-label="Account name" onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <input className={`${inputCls.replace('w-full', 'w-32')} num shrink-0 text-right`} inputMode="decimal" value={a.balance} placeholder="₱0" aria-label={`${a.name} balance`} onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, balance: e.target.value.replace(/[^0-9.]/g, '') } : x)))} />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {[['Maya', 'ewallet'], ['Bank', 'bank'], ['Savings', 'savings']].map(([n, t]) => (
                  <button key={n} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-[13px] font-medium text-zinc-700 hover:bg-zinc-50" onClick={() => setAccounts([...accounts, { name: n, type: t as AccountType, balance: '' }])}>
                    <Plus className="h-3.5 w-3.5" />{n}
                  </button>
                ))}
              </div>
              <Button className="w-full" onClick={step0Next} disabled={!accounts.some((a) => a.name.trim())}>Next</Button>
              <div className="flex flex-col items-start gap-1 text-[15px]">
                {onSignIn && cloudConfigured && <button className={alt} onClick={onSignIn}>I already have an account. Sign in</button>}
                <button className={alt} onClick={() => startDemo()}>Look around with sample data first</button>
                <button className={alt} onClick={() => file.current?.click()}>Restore from a backup instead</button>
              </div>
              {error && <Notice tone="error">{error}</Notice>}
              <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                if (f.size > 20_000_000) return setError('That file is too large to be a Walleft backup.')
                try { await importJson(await f.text()); await saveSettings({ onboarded: true }) } catch (err) { setError((err as Error).message) }
              }} />
            </Card>
          )}

          {step === 1 && (
            <Card className="space-y-5">
              <div className="flex items-start gap-3">
                <button className="-ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100" onClick={() => setStep(0)} aria-label="Back"><ArrowLeft className="h-4 w-4" /></button>
                <div>
                  <h2 className="text-xl font-semibold">How do you get money?</h2>
                  <p className="mt-1 text-[13px] text-zinc-500">Walleft uses this to forecast your balance.</p>
                </div>
              </div>
              <Segmented value={kind} className="w-full" onChange={(k) => { setKind(k); setRepeat(k === 'Allowance' ? 'weekly' : k === 'Salary' ? 'semimonthly' : 'monthly') }}
                options={(['Allowance', 'Salary', 'Client pay'] as const).map((k) => ({ value: k, label: k }))} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount (₱)"><input inputMode="decimal" className={`${inputCls} num`} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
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
              {repeat === 'semimonthly' && nextPayday(next) !== next && <Notice>The first one will be on {label(nextPayday(next))}, because this repeats on the 15th and 30th.</Notice>}
              {kind === 'Client pay' && <Notice>Paid in dollars? Add a USD account later in Accounts and plan it there.</Notice>}
              <div className="space-y-2">
                <Button className="w-full" onClick={() => once(() => finish(true))} disabled={toMinor(amount) <= 0}>Start using Walleft</Button>
                <Button kind="ghost" className="w-full" onClick={() => once(() => finish(false))}>Skip for now</Button>
              </div>
            </Card>
          )}
          <p className="mt-6 text-[13px] text-zinc-500">Your data stays on this device. Walleft never asks for OTPs or bank logins.</p>
        </div>
      </div>
    </div>
  )
}
