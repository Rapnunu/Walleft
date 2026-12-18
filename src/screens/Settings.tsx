import { useRef, useState } from 'react'
import { db, saveSettings, stamp, wipeAll } from '../db'
import type { Data } from '../useData'
import { download, exportCsv, exportJson, importJson } from '../lib/backup'
import { refreshRates } from '../lib/fx'
import { hashPin, validPin, verifyPin } from '../lib/lock'
import { COMMON_CURRENCIES, fromMinor, toMinor } from '../lib/money'
import { today } from '../lib/dates'
import type { Category, CategoryGroup } from '../lib/types'
import { Button, Card, Field, inputCls, Segmented, Sheet } from '../components/ui'

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div><p className="font-medium">{title}</p>{hint && <p className="text-xs text-slate-500">{hint}</p>}</div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`h-7 w-12 rounded-full p-1 transition ${on ? 'bg-emerald-600' : 'bg-slate-300'}`}>
      <span className={`block h-5 w-5 rounded-full bg-white transition ${on ? 'translate-x-5' : ''}`} />
    </button>
  )
}

export function Settings({ data }: { data: Data }) {
  const s = data.settings
  const [buffer, setBuffer] = useState(s.bufferOverride !== null ? String(fromMinor(s.bufferOverride)) : '')
  const [pinSheet, setPinSheet] = useState(false)
  const [cats, setCats] = useState(false)
  const [msg, setMsg] = useState('')
  const [confirmWipe, setConfirmWipe] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const autoBuffer = data.settings.bufferOverride === null ? data.buffer : null

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      {msg && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{msg}</p>}

      <Card>
        <h2 className="font-bold">Safe to spend</h2>
        <div className="py-3"><Segmented value={s.periodMode} onChange={(v) => saveSettings({ periodMode: v })} options={[{ value: 'income', label: 'Until next income' }, { value: 'weekly', label: 'Weekly (Mon–Sun)' }]} /></div>
        <Field label="Buffer (money that always stays untouched)" hint={autoBuffer !== null ? `Automatic: ₱${fromMinor(autoBuffer).toLocaleString()} — 7 days of your average spending on needs. Type an amount to set your own.` : 'Your own amount. Clear it to go back to automatic.'}>
          <input inputMode="decimal" className={inputCls} placeholder="Automatic" value={buffer}
            onChange={(e) => setBuffer(e.target.value.replace(/[^0-9.]/g, ''))}
            onBlur={() => saveSettings({ bufferOverride: buffer.trim() ? toMinor(buffer) : null })} />
        </Field>
        <Row title="Smart tips" hint="Suggestions on Home with one-tap actions."><Toggle label="Smart tips" on={s.tipsEnabled} onChange={(v) => saveSettings({ tipsEnabled: v, ...(v ? { dismissedTips: {} } : {}) })} /></Row>
        <button className="text-sm font-semibold text-emerald-700" onClick={() => setCats(true)}>Edit categories</button>
      </Card>

      <Card>
        <h2 className="font-bold">Currencies</h2>
        <p className="mt-1 text-sm text-slate-500">Totals are in pesos. Pick the other currencies you use; rates update from free reference-rate services when you're online.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {COMMON_CURRENCIES.map((c) => {
            const on = s.currencies.includes(c)
            return <button key={c} onClick={() => saveSettings({ currencies: on ? s.currencies.filter((x) => x !== c) : [...s.currencies, c] })}
              className={`rounded-full px-3 py-1.5 text-sm ring-1 ${on ? 'bg-emerald-600 text-white ring-emerald-600' : 'ring-slate-200'}`}>{c}</button>
          })}
        </div>
        {s.currencies.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {s.currencies.map((c) => {
              const r = data.fx.find((x) => x.currency === c)
              return (
                <li key={c} className="flex items-center justify-between gap-3 py-2">
                  <span>1 {c} = ₱</span>
                  <input inputMode="decimal" aria-label={`Rate for ${c}`} defaultValue={r ? r.rate.toFixed(4) : ''} placeholder="no rate yet" className="w-28 rounded-xl border border-slate-200 px-2 py-1 text-right"
                    onBlur={async (e) => { const v = Number(e.target.value); if (v > 0 && v !== r?.rate) await db.fx.put({ currency: c, rate: v, date: today(), source: 'manual' }) }} />
                  <span className="w-28 text-right text-xs text-slate-500">{r ? `${r.source === 'manual' ? 'your rate' : r.source}, ${r.date}` : ''}</span>
                </li>
              )
            })}
          </ul>
        )}
        <div className="mt-3 flex gap-2">
          <Button kind="soft" className="py-2 text-sm" onClick={async () => setMsg((await refreshRates([...s.currencies, ...data.accounts.map((a) => a.currency)], true)) === 'updated' ? 'Rates updated.' : "Couldn't reach the rate services. Saved rates still work.")}>Update rates now</Button>
          {data.fx.some((r) => r.source === 'manual') && <Button kind="ghost" className="py-2 text-sm" onClick={async () => { await db.fx.where('currency').anyOf(data.fx.filter((r) => r.source === 'manual').map((r) => r.currency)).delete(); await refreshRates(s.currencies, true) }}>Use live rates again</Button>}
        </div>
      </Card>

      <Card>
        <h2 className="font-bold">Privacy and security</h2>
        <Row title="Hide balances" hint="Shows ₱•••• until you tap Show. Good for commuting."><Toggle label="Hide balances" on={s.hideBalances} onChange={(v) => saveSettings({ hideBalances: v })} /></Row>
        <Row title="App lock" hint={s.lock ? 'PIN is on.' : 'Ask for a PIN when opening Wallet.'}><Button kind="soft" className="py-2 text-sm" onClick={() => setPinSheet(true)}>{s.lock ? 'Change' : 'Set PIN'}</Button></Row>
        {s.lock && (
          <Row title="Lock after" hint="Time in the background before the PIN is needed again.">
            <select className="rounded-xl border border-slate-200 px-2 py-1" value={s.autoLockSeconds} onChange={(e) => saveSettings({ autoLockSeconds: Number(e.target.value) })}>
              <option value={0}>Right away</option><option value={60}>1 minute</option><option value={300}>5 minutes</option>
            </select>
          </Row>
        )}
        <p className="mt-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">🔒 Wallet will never ask for your OTP, PIN, MPIN or bank login. Anyone who does is a scammer. Your data stays on this device.</p>
      </Card>

      <Card>
        <h2 className="font-bold">Backup</h2>
        <p className="mt-1 text-sm text-slate-500">Your data lives only on this device for now. Save a backup now and then.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button kind="soft" className="text-sm" onClick={async () => download(await exportJson(), `wallet-backup-${today()}.json`)}>Save backup</Button>
          <Button kind="soft" className="text-sm" onClick={async () => download(await exportCsv(), `wallet-${today()}.csv`)}>Export CSV</Button>
          <Button kind="ghost" className="col-span-2 text-sm" onClick={() => file.current?.click()}>Restore from backup…</Button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          if (f.size > 20_000_000) return setMsg('That file is too large to be a Wallet backup.')
          if (!confirm('Restoring replaces everything in Wallet with the backup. Continue?')) return
          try { await importJson(await f.text()); setMsg('Backup restored.') } catch (err) { setMsg((err as Error).message) }
        }} />
      </Card>

      <Card>
        <h2 className="font-bold text-rose-700">Erase everything</h2>
        <p className="mt-1 text-sm text-slate-500">Deletes all accounts, entries, plans and settings from this device. Type ERASE to confirm.</p>
        <div className="mt-3 flex gap-2">
          <input className={inputCls} value={confirmWipe} onChange={(e) => setConfirmWipe(e.target.value)} placeholder="ERASE" aria-label="Type ERASE to confirm" />
          <Button kind="danger" disabled={confirmWipe !== 'ERASE'} onClick={async () => { await wipeAll(); localStorage.clear(); location.reload() }}>Erase</Button>
        </div>
      </Card>
      <p className="pb-4 text-center text-xs text-slate-400">Wallet v1 · works offline</p>

      <PinSheet open={pinSheet} onClose={() => setPinSheet(false)} data={data} onDone={setMsg} />
      <Categories open={cats} onClose={() => setCats(false)} data={data} />
    </div>
  )
}

function PinSheet({ open, onClose, data, onDone }: { open: boolean; onClose: () => void; data: Data; onDone: (m: string) => void }) {
  const lock = data.settings.lock
  const [current, setCurrent] = useState('')
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const close = () => { setCurrent(''); setPin(''); setAgain(''); setError(''); onClose() }
  async function save(remove: boolean) {
    if (lock && !(await verifyPin(current, lock))) return setError('Current PIN is wrong.')
    if (remove) { await saveSettings({ lock: null }); onDone('App lock is off.'); return close() }
    if (!validPin(pin)) return setError('Use 4 to 8 digits.')
    if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) return setError('Pick a PIN that is harder to guess.')
    if (pin !== again) return setError("The PINs don't match.")
    await saveSettings({ lock: await hashPin(pin) })
    onDone('App lock is on.')
    close()
  }
  const pinInput = (v: string, set: (s: string) => void, label: string) => (
    <Field label={label}><input type="password" inputMode="numeric" autoComplete="off" maxLength={8} className={inputCls} value={v} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} /></Field>
  )
  return (
    <Sheet open={open} onClose={close} title={lock ? 'Change PIN' : 'Set a PIN'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(false) }}>
        {lock && pinInput(current, setCurrent, 'Current PIN')}
        {pinInput(pin, setPin, 'New PIN (4–8 digits)')}
        {pinInput(again, setAgain, 'New PIN again')}
        <p className="text-xs text-slate-500">If you forget your PIN, the only way back in is to clear the site's data, which erases Wallet. Keep a backup.</p>
        {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</p>}
        <div className="flex gap-2">
          {lock && <Button kind="ghost" onClick={() => save(true)}>Turn off</Button>}
          <Button type="submit" className="flex-1">Save PIN</Button>
        </div>
      </form>
    </Sheet>
  )
}

function Categories({ open, onClose, data }: { open: boolean; onClose: () => void; data: Data }) {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('🏷️')
  const [group, setGroup] = useState<CategoryGroup>('need')
  const groups: { value: CategoryGroup; label: string }[] = [{ value: 'need', label: 'Need' }, { value: 'want', label: 'Want' }, { value: 'savings', label: 'Savings' }, { value: 'income', label: 'Income' }]
  const update = (c: Category, patch: Partial<Category>) => db.categories.update(c.id, { ...patch, updatedAt: Date.now() })
  return (
    <Sheet open={open} onClose={onClose} title="Categories">
      <ul className="divide-y divide-slate-100">
        {data.categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            <span className="w-8 text-xl">{c.icon}</span>
            <span className="flex-1 font-medium">{c.name}</span>
            <select className="rounded-xl border border-slate-200 px-2 py-1 text-sm" value={c.group} onChange={(e) => update(c, { group: e.target.value as CategoryGroup })}>
              {groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
            <button className="px-2 text-slate-400 hover:text-rose-600" aria-label={`Delete ${c.name}`} onClick={() => update(c, { deleted: true })}>✕</button>
          </li>
        ))}
      </ul>
      <form className="mt-4 flex gap-2" onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return
        await db.categories.add(stamp({ name: name.trim().slice(0, 30), icon: [...icon][0] ?? '🏷️', group }) as Category)
        setName('')
      }}>
        <input className={`${inputCls} w-16 text-center`} value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Icon" />
        <input className={inputCls} value={name} placeholder="New category" onChange={(e) => setName(e.target.value)} />
        <select className="rounded-2xl border border-slate-200 px-2" value={group} onChange={(e) => setGroup(e.target.value as CategoryGroup)} aria-label="Group">
          {groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
        <Button type="submit" className="py-2">Add</Button>
      </form>
    </Sheet>
  )
}
