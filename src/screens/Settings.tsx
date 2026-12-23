import { useRef, useState } from 'react'
import { Download, FileSpreadsheet, RefreshCw, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { db, saveSettings, stamp } from '../db'
import type { Data } from '../useData'
import { download, exportCsv, exportJson, importJson } from '../lib/backup'
import { refreshRates } from '../lib/fx'
import { hashPin, validPin, verifyPin } from '../lib/lock'
import { COMMON_CURRENCIES, fromMinor, toMinor } from '../lib/money'
import { today } from '../lib/dates'
import type { Category, CategoryGroup } from '../lib/types'
import { Button, Card, CardHeader, Field, inputCls, Notice, PageHeader, Segmented, Sheet, Toggle } from '../components/ui'
import { CatIcon } from '../components/icons'
import { AccountCard, useAccount } from '../components/AccountSheets'
import { eraseDevice, syncNow } from '../cloud/account'
import { exitDemo, isDemo, startDemo } from '../lib/demo'

/** `stack` puts a wide control under its label on phones. */
function Row({ title, hint, stack, children }: { title: string; hint?: string; stack?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex justify-between border-t border-zinc-100 py-3.5 first:border-t-0 first:pt-0 ${stack ? 'flex-col gap-2 sm:flex-row sm:items-center sm:gap-4' : 'items-center gap-4'}`}>
      <div className="min-w-0"><p className="text-sm font-medium">{title}</p>{hint && <p className="mt-0.5 text-[13px] text-zinc-500">{hint}</p>}</div>
      <div className="shrink-0">{children}</div>
    </div>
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
  const acc = useAccount()
  const synced = !!acc.email && acc.status !== 'signed-out' && acc.status !== 'unavailable'
  const autoBuffer = data.settings.bufferOverride === null ? data.buffer : null

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      {msg && <div className="mb-4"><Notice tone="success">{msg}</Notice></div>}

      <div className="space-y-4 md:space-y-5">
        <AccountCard />
        <Card>
          <CardHeader title="Daily limit" subtitle="How the most you can spend today is worked out" />
          <Row stack title="Period" hint="Split money until your next income, or by calendar week.">
            <Segmented className="w-56" value={s.periodMode} onChange={(v) => saveSettings({ periodMode: v })} options={[{ value: 'income', label: 'To next income' }, { value: 'weekly', label: 'Weekly' }]} />
          </Row>
          <div className="border-t border-zinc-100 py-3.5">
            <Field label="Buffer: money that always stays untouched" hint={autoBuffer !== null ? `Automatic: ₱${fromMinor(autoBuffer).toLocaleString()}, which is 7 days of your average spending on needs that have no envelope. Type an amount to set your own.` : 'Your own amount. Clear it to go back to automatic.'}>
              <input inputMode="decimal" className={`${inputCls} md:max-w-xs`} placeholder="Automatic" value={buffer}
                onChange={(e) => setBuffer(e.target.value.replace(/[^0-9.]/g, ''))}
                onBlur={() => saveSettings({ bufferOverride: buffer.trim() ? toMinor(buffer) : null })} />
            </Field>
          </div>
          <Row title="Smart tips" hint="Suggestions on Home with one-tap actions."><Toggle label="Smart tips" on={s.tipsEnabled} onChange={(v) => saveSettings({ tipsEnabled: v, ...(v ? { dismissedTips: {} } : {}) })} /></Row>
          <Row title="Categories" hint="Add, remove or regroup categories."><Button size="sm" kind="outline" onClick={() => setCats(true)}>Edit</Button></Row>
        </Card>

        <Card>
          <CardHeader title="Currencies" subtitle="Totals are in pesos. Rates update from free reference-rate services when you're online." />
          <div className="flex flex-wrap gap-2">
            {COMMON_CURRENCIES.map((c) => {
              const on = s.currencies.includes(c)
              return <button key={c} aria-pressed={on} onClick={() => saveSettings({ currencies: on ? s.currencies.filter((x) => x !== c) : [...s.currencies, c] })}
                className={`h-8 rounded-lg border px-3 text-[13px] font-medium transition ${on ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 text-zinc-700 hover:border-zinc-300'}`}>{c}</button>
            })}
          </div>
          {s.currencies.length > 0 && (
            <ul className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 text-sm">
              {s.currencies.map((c) => {
                const r = data.fx.find((x) => x.currency === c)
                return (
                  <li key={c} className="flex items-center gap-3 px-3.5 py-2.5">
                    <span className="w-24 font-medium">1 {c} = ₱</span>
                    <input inputMode="decimal" aria-label={`Rate for ${c}`} defaultValue={r ? r.rate.toFixed(4) : ''} placeholder="No rate yet"
                      className="num h-9 w-28 rounded-lg border border-zinc-200 px-2.5 text-right outline-none focus:border-zinc-400"
                      onBlur={async (e) => { const v = Number(e.target.value); if (v > 0 && v !== r?.rate) await db.fx.put({ currency: c, rate: v, date: today(), source: 'manual' }) }} />
                    <span className="ml-auto text-right text-xs text-zinc-500">{r ? `${r.source === 'manual' ? 'Your rate' : r.source}, ${r.date}` : ''}</span>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" kind="outline" onClick={async () => setMsg((await refreshRates([...s.currencies, ...data.accounts.map((a) => a.currency)], true)) === 'updated' ? 'Rates updated.' : "Couldn't reach the rate services. Saved rates still work.")}><RefreshCw className="h-3.5 w-3.5" />Update rates now</Button>
            {data.fx.some((r) => r.source === 'manual') && <Button size="sm" kind="ghost" onClick={async () => { await db.fx.where('currency').anyOf(data.fx.filter((r) => r.source === 'manual').map((r) => r.currency)).delete(); await refreshRates(s.currencies, true) }}>Use live rates again</Button>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Privacy and security" />
          <Row title="Hide balances" hint="Shows ₱•••• until you tap the eye. Good for commuting."><Toggle label="Hide balances" on={s.hideBalances} onChange={(v) => saveSettings({ hideBalances: v })} /></Row>
          <Row title="App lock" hint={s.lock ? 'PIN is on.' : 'Ask for a PIN when opening Walleft.'}><Button size="sm" kind="outline" onClick={() => setPinSheet(true)}>{s.lock ? 'Change PIN' : 'Set PIN'}</Button></Row>
          {s.lock && (
            <Row title="Lock after" hint="Time in the background before the PIN is needed again.">
              <select className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-[13px]" value={s.autoLockSeconds} onChange={(e) => saveSettings({ autoLockSeconds: Number(e.target.value) })}>
                <option value={0}>Right away</option><option value={60}>1 minute</option><option value={300}>5 minutes</option>
              </select>
            </Row>
          )}
          <div className="mt-2 flex gap-3 rounded-xl bg-zinc-50 p-3.5 text-[13px] leading-relaxed text-zinc-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900" />
            <p>Walleft will never ask for your OTP, PIN, MPIN or bank login. Anyone who does is a scammer. {synced ? 'Your entries are visible only to you when signed in. The PIN stays on this device.' : 'Your data stays on this device.'}</p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Backup" subtitle={synced ? 'Your entries are saved in your account. A backup file is still handy to keep.' : 'Your data lives only on this device. Save a backup now and then, or sign in to keep it in your account.'} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" kind="outline" onClick={async () => download(await exportJson(), `walleft-backup-${today()}.json`)}><Download className="h-3.5 w-3.5" />Save backup</Button>
            <Button size="sm" kind="outline" onClick={async () => download(await exportCsv(), `walleft-${today()}.csv`)}><FileSpreadsheet className="h-3.5 w-3.5" />Export CSV</Button>
            <Button size="sm" kind="ghost" onClick={() => file.current?.click()}><Upload className="h-3.5 w-3.5" />Restore from backup</Button>
          </div>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            if (f.size > 20_000_000) return setMsg('That file is too large to be a Walleft backup.')
            if (!confirm(`Restoring replaces everything in Walleft with the backup${synced ? ', on every device signed in to your account' : ''}. Continue?`)) return
            try {
              // Get edits made on other devices first, so the restore replaces those too.
              if (synced) await syncNow()
              await importJson(await f.text())
              if (synced) await syncNow()
              setMsg('Backup restored.')
            } catch (err) { setMsg((err as Error).message) }
          }} />
        </Card>

        <Card>
          <CardHeader title="Sample data" subtitle={isDemo() ? 'You’re looking at made-up entries. Your real entries are safe and come back when you exit.' : 'Look around Walleft with made-up entries. Your real entries stay untouched and nothing is synced.'} />
          {isDemo()
            ? <Button size="sm" onClick={() => exitDemo()}>Exit sample data</Button>
            : <Button size="sm" kind="outline" onClick={() => startDemo()}>Explore with sample data</Button>}
        </Card>

        <Card className="border-red-200/70">
          <CardHeader title="Erase everything" subtitle="Deletes all accounts, entries, plans and settings from this device. If you're signed in, this also signs you out; your account keeps its entries. Type ERASE to confirm." />
          <div className="flex gap-2">
            <input className={`${inputCls} md:max-w-xs`} value={confirmWipe} onChange={(e) => setConfirmWipe(e.target.value)} placeholder="ERASE" aria-label="Type ERASE to confirm" />
            <Button kind="danger" disabled={confirmWipe !== 'ERASE'} onClick={() => eraseDevice()}><Trash2 className="h-4 w-4" />Erase</Button>
          </div>
        </Card>
        <p className="pb-4 text-center text-xs text-zinc-400">Walleft v2 · Works offline</p>
      </div>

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
        <Notice>If you forget your PIN, the only way back in is to clear the site's data, which erases Walleft. Keep a backup.</Notice>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2">
          {lock && <Button kind="outline" onClick={() => save(true)}>Turn off</Button>}
          <Button type="submit" className="flex-1">Save PIN</Button>
        </div>
      </form>
    </Sheet>
  )
}

function Categories({ open, onClose, data }: { open: boolean; onClose: () => void; data: Data }) {
  const [name, setName] = useState('')
  const [group, setGroup] = useState<CategoryGroup>('need')
  const groups: { value: CategoryGroup; label: string }[] = [{ value: 'need', label: 'Need' }, { value: 'want', label: 'Want' }, { value: 'savings', label: 'Savings' }, { value: 'income', label: 'Income' }]
  const update = (c: Category, patch: Partial<Category>) => db.categories.update(c.id, { ...patch, updatedAt: Date.now() })
  return (
    <Sheet open={open} onClose={onClose} title="Categories">
      <ul className="-mx-1 divide-y divide-zinc-100">
        {data.categories.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-1 py-2">
            <CatIcon category={c} />
            <span className="flex-1 text-sm font-medium">{c.name}</span>
            <select className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-[13px]" value={c.group} onChange={(e) => update(c, { group: e.target.value as CategoryGroup })} aria-label={`${c.name} group`}>
              {groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
            <button className="rounded-lg p-2 text-zinc-400 hover:bg-red-50 hover:text-red-600" aria-label={`Delete ${c.name}`} onClick={() => update(c, { deleted: true })}><X className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <form className="mt-4 flex gap-2" onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return
        await db.categories.add(stamp({ name: name.trim().slice(0, 30), icon: '', group }) as Category)
        setName('')
      }}>
        <input className={inputCls} value={name} placeholder="New category" onChange={(e) => setName(e.target.value)} aria-label="New category name" />
        <select className="h-11 rounded-xl border border-zinc-200 bg-white px-2 text-sm" value={group} onChange={(e) => setGroup(e.target.value as CategoryGroup)} aria-label="Group">
          {groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
        <Button type="submit">Add</Button>
      </form>
    </Sheet>
  )
}
