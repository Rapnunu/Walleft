import { useState } from 'react'
import { ArrowRight, Lock, Plus } from 'lucide-react'
import { closeEnvelope, moveMoney, moveToSavings, setAside } from '../actions'
import { db, stamp } from '../db'
import { useOnce } from '../lib/useOnce'
import type { Data } from '../useData'
import { label } from '../lib/dates'
import { canHoldMoney, toGo, type EnvelopeStatus } from '../lib/envelopes'
import { txnBase } from '../lib/forecast'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import { toast } from '../lib/toast'
import type { Category, CategoryGroup } from '../lib/types'
import { Button, Card, CardHeader, Empty, Field, inputCls, Money, Notice, PageHeader, Segmented, Sheet } from '../components/ui'
import type { AddPreset } from '../components/QuickAdd'
import { AccountIcon, CatIcon } from '../components/icons'

const digits = (s: string) => s.replace(/[^0-9.]/g, '')
/** The holders most people need first. The rest keep their usual order. */
const FIRST = ['bills', 'medical', 'transport', 'food']
const rank = (c: Category) => { const i = FIRST.indexOf(c.name.toLowerCase()); return i < 0 ? FIRST.length : i }

export function Envelopes({ data, onAdd }: { data: Data; onAdd: (preset: AddPreset) => void }) {
  const [divide, setDivide] = useState(false)
  const [save, setSave] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const hide = data.settings.hideBalances
  const { envelopes, unassigned } = data
  const started = envelopes.length > 0
  const savings = data.accounts.filter((a) => a.type === 'savings' && !a.archived)
  function useSome() {
    const top = (list: typeof data.accounts) => [...list].sort((a, b) => (data.balances[b.id] ?? 0) - (data.balances[a.id] ?? 0))
    const from = top(savings)[0]
    const to = top(data.accounts.filter((a) => a.type !== 'savings' && !a.archived && a.currency === from?.currency))[0]
    onAdd({ type: 'transfer', accountId: from?.id, toAccountId: to?.id, note: 'From savings' })
  }
  const current = envelopes.find((e) => e.category.id === open)

  return (
    <div>
      <PageHeader title="Envelopes" subtitle="Give your money a job, so bills money isn't spent on something else"
        action={started && <Button className="shrink-0 whitespace-nowrap" onClick={() => setDivide(true)}><Plus className="h-4 w-4" strokeWidth={2.5} />Set aside</Button>} />

      <section className="mb-4 rounded-3xl bg-zinc-950 p-6 text-white md:mb-5 md:p-7">
        <p className="text-[13px] text-zinc-400">{unassigned < 0 ? 'Set aside more than you have' : 'Not set aside yet'}</p>
        <Money value={Math.abs(unassigned)} hide={hide} animate className={`mt-2 block text-4xl font-semibold tracking-tight md:text-5xl ${unassigned < 0 ? 'text-amber-300' : ''}`} />
        <p className="mt-2 text-sm text-zinc-400">
          {unassigned < 0
            ? 'Take money out of an envelope so they match your real money.'
            : <><Money value={data.inEnvelopes} hide={hide} /> of your <Money value={data.everyday} hide={hide} /> everyday money is in envelopes.</>}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Your envelopes" subtitle={started ? 'Spending in a category comes out of its envelope' : undefined} />
          {started ? (
            <ul className="-mx-2">
              {envelopes.map((e) => <EnvelopeRow key={e.category.id} e={e} hide={hide} onClick={() => setOpen(e.category.id)} />)}
            </ul>
          ) : (
            <div className="space-y-4 text-sm leading-relaxed text-zinc-600">
              <p>An envelope holds money for one thing, like bills, medical or transport. When you log an expense, it comes out of that envelope, so you always see what is left for each.</p>
              <p>Your money stays in the same accounts. Envelopes only show what it is for.</p>
              <Button onClick={() => setDivide(true)}>Set up envelopes <ArrowRight className="h-4 w-4" /></Button>
            </div>
          )}
        </Card>

        <Card className="self-start lg:col-span-2">
          <CardHeader title="Savings" subtitle="Kept out of your daily limit"
            action={<span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Lock className="h-4 w-4" aria-hidden="true" /></span>} />
          <Money value={data.savings} hide={hide} animate className="block text-2xl font-semibold tracking-tight" />
          {savings.length > 0 ? (
            <ul className="mt-3 divide-y divide-zinc-100">
              {savings.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  <AccountIcon type={a.type} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                  <Money value={data.balances[a.id] ?? 0} currency={a.currency} hide={hide} className="text-sm font-semibold" />
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-zinc-500">No savings account yet. Your first move creates one.</p>}
          {data.savings > 0 && <Advice data={data} />}
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" onClick={() => setSave(true)}>Add to savings</Button>
            {data.savings > 0 && <Button kind="outline" className="flex-1" onClick={useSome}>Use some</Button>}
          </div>
        </Card>
      </div>

      {divide && <DivideSheet data={data} onClose={() => setDivide(false)} />}
      {save && <SaveSheet data={data} onClose={() => setSave(false)} />}
      {current && <EnvelopeSheet key={current.category.id} e={current} data={data} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** How much of the savings is reasonable to use this month, and why. */
function Advice({ data }: { data: Data }) {
  const { advice } = data
  const m = (v: number) => formatMoney(v, 'PHP', { hide: data.settings.hideBalances })
  const why = advice.cushion !== null
    ? `At most 10% of your savings a month, always leaving ${m(advice.cushion)}, about a month of your spending, for emergencies.`
    : 'At most 10% of your savings a month. Once you have two weeks of entries, Walleft also keeps a month of your spending untouched.'
  return (
    <div className="mt-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-[13px] leading-relaxed text-emerald-900">
      <p className="font-medium">
        {advice.left > 0 ? <>If you need it, use up to <span className="num font-semibold">{m(advice.left)}</span> this month</>
          : advice.limit > 0 ? "You've used what we recommend for this month" : 'Best to leave your savings alone for now'}
      </p>
      <p className="mt-1 text-emerald-800">{why}{advice.used > 0 && ` You took out ${m(advice.used)} this month.`}</p>
    </div>
  )
}

function EnvelopeRow({ e, hide, onClick }: { e: EnvelopeStatus; hide: boolean; onClick: () => void }) {
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const goal = e.category.monthlyBudget ?? 0
  const share = goal > 0 ? Math.min(1, Math.max(0, e.addedThisMonth) / goal) : 0
  const left = toGo(e)
  return (
    <li>
      <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-zinc-50">
        <CatIcon category={e.category} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-medium">{e.category.name}</span>
            <span className={`num shrink-0 text-base font-semibold ${e.left < 0 ? 'text-red-600' : ''}`}>{m(Math.max(0, e.left))} <span className="text-xs font-normal text-zinc-500">left</span></span>
          </span>
          {goal > 0 && (
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden="true">
              <span className="anim-grow-x block h-1.5 rounded-full bg-zinc-900" style={{ width: `${share * 100}%` }} />
            </span>
          )}
          {(e.left < 0 || goal > 0) && (
            <span className={`mt-1 block text-xs ${e.left < 0 ? 'text-red-600' : 'text-zinc-500'}`}>
              {e.left < 0 ? `Spent ${m(-e.left)} more than it had` : left > 0 ? `${m(left)} more to set aside for this month's ${m(goal)}` : `This month's ${m(goal)} is set aside`}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

/** Put free money into several envelopes at once. */
function DivideSheet({ data, onClose }: { data: Data; onClose: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [group, setGroup] = useState<CategoryGroup>('need')
  const hide = data.settings.hideBalances
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const status = new Map(data.envelopes.map((e) => [e.category.id, e]))
  const cats = data.categories.filter(canHoldMoney).sort((a, b) => Number(!a.envelope) - Number(!b.envelope) || rank(a) - rank(b))
  const total = cats.reduce((s, c) => s + toMinor(amounts[c.id] || '0'), 0)
  const rest = data.unassigned - total

  const once = useOnce()
  async function submit() {
    if (total <= 0 || rest < 0) return
    await setAside(cats.map((c) => ({ id: c.id, amount: toMinor(amounts[c.id] || '0') })))
    toast(`${m(total)} set aside`)
    onClose()
  }
  async function addCategory() {
    const n = name.trim().slice(0, 30)
    if (!n) return
    if (cats.some((c) => c.name.toLowerCase() === n.toLowerCase())) return toast(`You already have ${n}`)
    await db.categories.add(stamp({ name: n, icon: '', group }) as Category)
    setName(''); setAdding(false)
  }

  return (
    <Sheet open onClose={onClose} title="Set money aside">
      <form onSubmit={(ev) => { ev.preventDefault(); once(submit) }}>
        <div className="sticky -top-5 z-10 -mx-1 mb-2 bg-white px-1 pb-3 pt-1 sm:-top-6">
          <div className={`flex items-baseline justify-between rounded-xl px-3.5 py-3 text-sm ${rest < 0 ? 'bg-red-50 text-red-700' : 'bg-zinc-100 text-zinc-700'}`} role="status">
            <span>{rest < 0 ? 'More than you have by' : 'Still not set aside'}</span>
            <span className="num text-base font-semibold">{m(Math.abs(rest))}</span>
          </div>
        </div>
        <ul className="-mx-1 divide-y divide-zinc-100">
          {cats.map((c) => {
            const e = status.get(c.id)
            const suggest = toGo(e ?? { category: c, addedThisMonth: 0 })
            const room = Math.min(suggest, rest + toMinor(amounts[c.id] || '0'))
            return (
              <li key={c.id} className="flex items-center gap-3 px-1 py-2.5">
                <CatIcon category={c} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {e ? (e.left < 0 ? `${m(-e.left)} over` : `${m(e.left)} left`) : 'Empty'}
                    {room > 0 && !amounts[c.id] && <> · <button type="button" className="font-medium text-zinc-900 underline underline-offset-2" onClick={() => setAmounts({ ...amounts, [c.id]: String(fromMinor(room)) })}>Add {m(room)}</button></>}
                  </span>
                </span>
                <input inputMode="decimal" aria-label={`Amount for ${c.name}`} placeholder="₱0" value={amounts[c.id] ?? ''}
                  onChange={(ev) => setAmounts({ ...amounts, [c.id]: digits(ev.target.value) })}
                  className={`${inputCls.replace('w-full', 'w-28')} num shrink-0 text-right`} />
              </li>
            )
          })}
        </ul>
        {adding ? (
          <div className="mt-3 space-y-2 rounded-xl border border-zinc-200 p-3">
            <input autoFocus className={inputCls} value={name} maxLength={30} placeholder="Name, such as Rent or Pets" aria-label="New envelope name" onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCategory() } }} />
            <div className="flex gap-2">
              <Segmented className="flex-1" value={group} onChange={setGroup} options={[{ value: 'need', label: 'Need' }, { value: 'want', label: 'Want' }]} />
              <Button size="sm" onClick={addCategory} disabled={!name.trim()}>Add</Button>
            </div>
          </div>
        ) : <Button kind="ghost" size="sm" className="mt-2" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />New envelope</Button>}
        <Button type="submit" className="mt-4 w-full" disabled={total <= 0 || rest < 0}>Set aside{total > 0 ? ` ${m(total)}` : ''}</Button>
      </form>
    </Sheet>
  )
}

function EnvelopeSheet({ e, data, onClose }: { e: EnvelopeStatus; data: Data; onClose: () => void }) {
  const c = e.category
  const [mode, setMode] = useState<'in' | 'out'>('in')
  const [amount, setAmount] = useState(e.left < 0 ? String(fromMinor(-e.left)) : '')
  const [other, setOther] = useState('')
  const [error, setError] = useState('')
  const hide = data.settings.hideBalances
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const others = data.envelopes.filter((x) => x.category.id !== c.id)
  const recent = data.txns.filter((t) => t.type === 'expense' && !t.adjustment && t.categoryId === c.id && t.date <= data.today)
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)).slice(0, 4)

  const once = useOnce()
  async function submit() {
    const v = toMinor(amount || '0')
    if (v <= 0) return setError('Enter an amount above zero.')
    const source = mode === 'out' ? e.left : other ? others.find((x) => x.category.id === other)?.left ?? 0 : data.unassigned
    if (v > source) return setError(`Only ${m(Math.max(0, source))} is there to move.`)
    await (mode === 'in' ? moveMoney(other || null, c.id, v) : moveMoney(c.id, other || null, v))
    toast(mode === 'in' ? `${m(v)} added to ${c.name}` : `${m(v)} taken out of ${c.name}`)
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={c.name}>
      <form onSubmit={(ev) => { ev.preventDefault(); once(submit) }} className="space-y-4">
        <div>
          <p className="text-[13px] text-zinc-500">{e.left < 0 ? 'Spent more than it had by' : 'Left in this envelope'}</p>
          <p className={`num mt-1 text-3xl font-semibold tracking-tight ${e.left < 0 ? 'text-red-600' : ''}`}>{m(Math.abs(e.left))}</p>
        </div>
        <Segmented value={mode} onChange={(v) => { setMode(v); setError('') }} options={[{ value: 'in', label: 'Put money in' }, { value: 'out', label: 'Take money out' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₱)"><input inputMode="decimal" className={`${inputCls} num`} value={amount} placeholder="0" onChange={(ev) => { setAmount(digits(ev.target.value)); setError('') }} /></Field>
          <Field label={mode === 'in' ? 'From' : 'To'}>
            <select className={inputCls} value={other} onChange={(ev) => { setOther(ev.target.value); setError('') }}>
              <option value="">Not set aside ({m(data.unassigned)})</option>
              {others.map((x) => <option key={x.category.id} value={x.category.id}>{x.category.name} ({m(x.left)})</option>)}
            </select>
          </Field>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" className="w-full">{mode === 'in' ? 'Put in' : 'Take out'}</Button>
      </form>

      <div className="mt-5 border-t border-zinc-100 pt-4">
        <Field label="Monthly budget (₱)" hint="How much this envelope should get each month. Leave blank for none.">
          <input inputMode="decimal" className={`${inputCls} num`} placeholder="No budget" defaultValue={c.monthlyBudget ? String(fromMinor(c.monthlyBudget)) : ''}
            onBlur={(ev) => { const v = toMinor(digits(ev.target.value) || '0'); if (v !== (c.monthlyBudget ?? 0)) db.categories.update(c.id, { monthlyBudget: v > 0 ? v : undefined, updatedAt: Date.now() }) }} />
        </Field>
      </div>

      <div className="mt-5 border-t border-zinc-100 pt-4">
        <p className="text-[13px] font-medium text-zinc-700">Latest spending</p>
        {recent.length === 0 ? <Empty>Nothing spent here yet.</Empty> : (
          <ul className="mt-1 divide-y divide-zinc-100">
            {recent.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0"><span className="block truncate">{t.note || c.name}</span><span className="text-xs text-zinc-500">{label(t.date, data.today)}</span></span>
                <Money value={txnBase(t, data.rates)} hide={hide} className="font-medium" />
              </li>
            ))}
          </ul>
        )}
      </div>
      <Button kind="ghost" className="mt-2 w-full text-zinc-500" onClick={async () => { await closeEnvelope(c.id); toast(`${c.name} envelope closed`); onClose() }}>
        Close envelope{e.left > 0 ? ` and free ${m(e.left)}` : ''}
      </Button>
    </Sheet>
  )
}

function SaveSheet({ data, onClose }: { data: Data; onClose: () => void }) {
  const hide = data.settings.hideBalances
  const m = (v: number) => formatMoney(v, 'PHP', { hide })
  const from = data.accounts.filter((a) => a.type !== 'savings' && !a.archived && a.currency === 'PHP').sort((a, b) => (data.balances[b.id] ?? 0) - (data.balances[a.id] ?? 0))
  const to = data.accounts.filter((a) => a.type === 'savings' && !a.archived && a.currency === 'PHP')
  const [amount, setAmount] = useState('')
  const [fromId, setFromId] = useState(from[0]?.id ?? '')
  const [toId, setToId] = useState(to[0]?.id ?? '')
  const [error, setError] = useState('')
  const free = Math.max(0, data.unassigned)

  const once = useOnce()
  async function submit() {
    const v = toMinor(amount || '0')
    const a = from.find((x) => x.id === fromId)
    if (!a) return setError('Add a cash, e-wallet or bank account in pesos first.')
    if (v <= 0) return setError('Enter an amount above zero.')
    if (v > (data.balances[a.id] ?? 0)) return setError(`${a.name} only has ${m(data.balances[a.id] ?? 0)}.`)
    if (v > free) return setError(`Only ${m(free)} is not in an envelope. Take money out of one first.`)
    await moveToSavings(v, a.id, toId || null)
    toast(`${m(v)} saved`)
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title="Add to savings">
      <form onSubmit={(ev) => { ev.preventDefault(); once(submit) }} className="space-y-4">
        <Field label="Amount (₱)"><input autoFocus inputMode="decimal" className={`${inputCls} num`} value={amount} placeholder="0" onChange={(e) => { setAmount(digits(e.target.value)); setError('') }} /></Field>
        {free > 0 && (
          <div className="flex flex-wrap gap-2">
            {[10, 20, 30].map((p) => {
              const v = Math.floor((free * p) / 100 / 100) * 100
              return v > 0 && <Button key={p} size="sm" kind="outline" onClick={() => { setAmount(String(fromMinor(v))); setError('') }}>{p}% · {m(v)}</Button>
            })}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <select className={inputCls} value={fromId} onChange={(e) => { setFromId(e.target.value); setError('') }}>
              {from.map((a) => <option key={a.id} value={a.id}>{a.name} ({m(data.balances[a.id] ?? 0)})</option>)}
            </select>
          </Field>
          <Field label="To">
            <select className={inputCls} value={toId} onChange={(e) => setToId(e.target.value)}>
              {to.length === 0 && <option value="">New: Savings</option>}
              {to.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <Notice>This records the move in Walleft. Move the real money in your bank or e-wallet app too.</Notice>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" className="w-full">Move to savings</Button>
      </form>
    </Sheet>
  )
}
