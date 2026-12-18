import { useEffect, useRef, useState } from 'react'
import { useData } from './useData'
import { seedCategories } from './db'
import { refreshRates } from './lib/fx'
import type { Occurrence } from './lib/schedule'
import type { Tip } from './lib/tips'
import type { Planned, Txn } from './lib/types'
import { QuickAdd, type AddPreset } from './components/QuickAdd'
import { PlanForm, type PlanPreset } from './components/PlanForm'
import { OccurrenceSheet } from './components/OccurrenceSheet'
import { Home } from './screens/Home'
import { Plan } from './screens/Plan'
import { Accounts } from './screens/Accounts'
import { History } from './screens/History'
import { Settings } from './screens/Settings'
import { Dashboard } from './screens/Dashboard'
import { Onboarding } from './screens/Onboarding'
import { LockScreen } from './screens/LockScreen'

type Tab = 'home' | 'dashboard' | 'plan' | 'accounts' | 'history' | 'settings'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'dashboard', label: 'Dashboard', icon: '📊' },
  { id: 'plan', label: 'Plan', icon: '🗓️' },
  { id: 'accounts', label: 'Accounts', icon: '👛' },
  { id: 'history', label: 'History', icon: '🧾' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
]

export default function App() {
  const data = useData()
  const [tab, setTab] = useState<Tab>('home')
  const [locked, setLocked] = useState(true)
  const [add, setAdd] = useState<{ preset?: AddPreset; editing?: Txn } | null>(null)
  const [planForm, setPlanForm] = useState<{ editing?: Planned; preset?: PlanPreset } | null>(null)
  const [occ, setOcc] = useState<Occurrence | null>(null)
  const [historyAccount, setHistoryAccount] = useState<string | undefined>()
  const hiddenAt = useRef<number | null>(null)
  const lock = data.settings.lock

  useEffect(() => { seedCategories() }, [])
  // Start unlocked when no PIN is set, so setting one later doesn't lock you out at once.
  useEffect(() => { if (data.ready && !lock) setLocked(false) }, [data.ready, lock])

  // Auto-lock after time in the background.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current !== null && lock && Date.now() - hiddenAt.current >= data.settings.autoLockSeconds * 1000) setLocked(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [lock, data.settings.autoLockSeconds])

  // Refresh exchange rates when online and foreign currencies are in use.
  const currencies = [...new Set([...data.settings.currencies, ...data.accounts.map((a) => a.currency), ...data.planned.map((p) => p.currency)])].filter((c) => c !== 'PHP').sort().join(',')
  useEffect(() => {
    if (!currencies) return
    const run = () => refreshRates(currencies.split(','))
    run()
    window.addEventListener('online', run)
    return () => window.removeEventListener('online', run)
  }, [currencies])

  if (!data.ready) return <div className="flex h-full items-center justify-center text-slate-400">Loading…</div>
  if (lock && locked) return <LockScreen lock={lock} onUnlock={() => setLocked(false)} />
  if (!data.settings.onboarded) return <Onboarding />

  const onTip = (t: Tip) => {
    if (t.action.kind === 'plan') setTab('plan')
    else if (t.action.kind === 'dashboard') setTab('dashboard')
    else if (t.action.kind === 'add') setAdd({ preset: t.action.preset })
    else setPlanForm({ preset: { ...t.action.preset, type: 'expense' } })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-5xl">
      <nav className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-1 p-4 md:flex" aria-label="Main">
        <p className="mb-4 px-3 text-xl font-extrabold">👛 Wallet</p>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-2xl px-3 py-2.5 text-left font-semibold ${tab === t.id ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600 hover:bg-slate-100'}`}>
            <span className="mr-2">{t.icon}</span>{t.label}
          </button>
        ))}
        <button onClick={() => setAdd({})} className="mt-4 rounded-2xl bg-emerald-600 px-3 py-3 font-bold text-white">+ Add</button>
        {lock && <button onClick={() => setLocked(true)} className="mt-auto rounded-2xl px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-100">🔒 Lock now</button>}
      </nav>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-3 md:pb-8 md:pt-5">
        <div className="mx-auto max-w-xl">
          <header className="mb-3 flex items-center justify-between md:hidden">
            <span className="text-lg font-extrabold">👛 Wallet</span>
            <span className="flex gap-1">
              {lock && <button onClick={() => setLocked(true)} className="rounded-full px-3 py-2 text-slate-500 hover:bg-slate-100" aria-label="Lock now">🔒</button>}
              <button onClick={() => setTab('settings')} className={`rounded-full px-3 py-2 hover:bg-slate-100 ${tab === 'settings' ? 'bg-emerald-100' : ''}`} aria-label="Settings">⚙️</button>
            </span>
          </header>
          {tab === 'home' && <Home data={data} onTip={onTip} onPlan={() => setTab('plan')} onOccurrence={setOcc} />}
          {tab === 'dashboard' && <Dashboard data={data} />}
          {tab === 'plan' && <Plan data={data} onAdd={() => setPlanForm({})} onOccurrence={setOcc} onEdit={(p) => setPlanForm({ editing: p })} />}
          {tab === 'accounts' && <Accounts data={data} onOpen={(id) => { setHistoryAccount(id); setTab('history') }} />}
          {tab === 'history' && <History key={historyAccount ?? 'all'} data={data} accountFilter={historyAccount} onEdit={(t) => setAdd({ editing: t })} />}
          {tab === 'settings' && <Settings data={data} />}
        </div>
      </main>

      <button onClick={() => setAdd({})} aria-label="Add entry"
        className="fixed bottom-20 right-5 z-30 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 active:scale-95 md:hidden"><svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg></button>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
        {TABS.filter((t) => t.id !== 'settings').map((t) => (
          <button key={t.id} onClick={() => { setTab(t.id); if (t.id === 'history') setHistoryAccount(undefined) }} className={`flex min-w-0 flex-col items-center py-2 text-[10px] font-semibold min-[380px]:text-[11px] ${tab === t.id ? 'text-emerald-700' : 'text-slate-500'}`}>
            <span className="text-xl">{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>

      <QuickAdd open={add !== null} onClose={() => setAdd(null)} data={data} preset={add?.preset} editing={add?.editing} />
      <PlanForm open={planForm !== null} onClose={() => setPlanForm(null)} data={data} editing={planForm?.editing} preset={planForm?.preset} />
      <OccurrenceSheet occ={occ} data={data} onClose={() => setOcc(null)} onEdit={() => { const p = occ?.planned; setOcc(null); if (p) setPlanForm({ editing: p }) }} />
    </div>
  )
}
