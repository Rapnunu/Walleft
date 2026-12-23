import { useEffect, useRef, useState } from 'react'
import { ChartColumn, House, CalendarDays, Wallet as WalletIcon, ReceiptText, Settings as SettingsIcon, Lock, Plus, Cloud, Mail } from 'lucide-react'
import { useData } from './useData'
import { seedCategories } from './db'
import { exitDemo, isDemo } from './lib/demo'
import { refreshRates } from './lib/fx'
import type { Occurrence } from './lib/schedule'
import type { Tip } from './lib/tips'
import type { Planned, Txn } from './lib/types'
import { QuickAdd, type AddPreset } from './components/QuickAdd'
import { PlanForm, type PlanPreset } from './components/PlanForm'
import { OccurrenceSheet } from './components/OccurrenceSheet'
import { Logo } from './components/icons'
import { Toaster } from './components/motion'
import { AppSkeleton } from './components/Skeleton'
import { Home } from './screens/Home'
import { Envelopes } from './screens/Envelopes'
import { Plan } from './screens/Plan'
import { Accounts } from './screens/Accounts'
import { History } from './screens/History'
import { Settings } from './screens/Settings'
import { Dashboard } from './screens/Dashboard'
import { Onboarding } from './screens/Onboarding'
import { LockScreen } from './screens/LockScreen'
import { AuthSheet, LinkChoiceSheet, useAccount } from './components/AccountSheets'
import { initAccount } from './cloud/account'
import { toast } from './lib/toast'

type Tab = 'home' | 'envelopes' | 'dashboard' | 'plan' | 'accounts' | 'history' | 'settings'
const TABS = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'envelopes', label: 'Envelopes', Icon: Mail },
  { id: 'plan', label: 'Plan', Icon: CalendarDays },
  { id: 'accounts', label: 'Accounts', Icon: WalletIcon },
  { id: 'dashboard', label: 'Dashboard', Icon: ChartColumn },
  { id: 'history', label: 'History', Icon: ReceiptText },
] as const
/** Five fit on a phone; History sits in the top bar there. */
const PHONE_TABS = TABS.filter((t) => t.id !== 'history')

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

  const [authLink, setAuthLink] = useState<null | 'reset' | 'sign-in'>(null)
  const account = useAccount()
  const offerSignIn = account.status === 'signed-out'
  useEffect(() => { if (!isDemo()) seedCategories() }, [])
  useEffect(() => {
    initAccount()
    // Links from account emails (confirm email, reset password).
    const q = new URLSearchParams(location.search)
    const a = q.get('account')
    if (a === 'reset' && q.get('token')) setAuthLink('reset')
    else if (a === 'verified') { history.replaceState(null, '', '/'); toast('Email confirmed. Sign in to start syncing.'); setAuthLink('sign-in') }
  }, [])
  const accountSheets = (
    <>
      <LinkChoiceSheet />
      <AuthSheet open={authLink !== null} onClose={() => { setAuthLink(null); if (authLink === 'reset') history.replaceState(null, '', '/') }} initialMode={authLink ?? 'sign-in'} />
    </>
  )
  // Start unlocked when no PIN is set, so setting one later doesn't lock you out at once.
  useEffect(() => { if (data.ready && !lock) setLocked(false) }, [data.ready, lock])
  useEffect(() => { window.scrollTo(0, 0) }, [tab])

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

  if (!data.ready) return <AppSkeleton />
  if (lock && locked) return <LockScreen lock={lock} onUnlock={() => setLocked(false)} />
  if (!data.settings.onboarded) return <><Onboarding onSignIn={() => setAuthLink('sign-in')} />{accountSheets}<Toaster /></>

  const onTip = (t: Tip) => {
    if (t.action.kind === 'plan') setTab('plan')
    else if (t.action.kind === 'dashboard') setTab('dashboard')
    else if (t.action.kind === 'envelopes') setTab('envelopes')
    else if (t.action.kind === 'occurrence') setOcc(t.action.occurrence)
    else if (t.action.kind === 'add') setAdd({ preset: t.action.preset })
    else setPlanForm({ preset: { ...t.action.preset, type: 'expense' } })
  }
  const go = (id: Tab) => { setTab(id); if (id === 'history') setHistoryAccount(undefined) }

  return (
    <div className="min-h-full md:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-zinc-200/80 bg-white px-4 py-6 md:flex">
        <Logo className="px-2" />
        <button onClick={() => setAdd({})} className="mt-7 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-zinc-900 text-sm font-medium text-white hover:bg-zinc-800">
          <Plus className="h-4 w-4" strokeWidth={2.5} /> New entry
        </button>
        <nav className="mt-6 flex flex-col gap-0.5" aria-label="Main">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
              className={`flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${tab === id ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900'}`}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={tab === id ? 2.25 : 1.75} />{label}
            </button>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-0.5 border-t border-zinc-100 pt-4">
          {offerSignIn && (
            <button onClick={() => setAuthLink('sign-in')} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900">
              <Cloud className="h-[18px] w-[18px]" strokeWidth={1.75} />Sign in to sync
            </button>
          )}
          <button onClick={() => go('settings')} aria-current={tab === 'settings' ? 'page' : undefined}
            className={`flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium ${tab === 'settings' ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900'}`}>
            <SettingsIcon className="h-[18px] w-[18px]" strokeWidth={1.75} />Settings
          </button>
          {lock && (
            <button onClick={() => setLocked(true)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900">
              <Lock className="h-[18px] w-[18px]" strokeWidth={1.75} />Lock now
            </button>
          )}
        </div>
      </aside>

      {isDemo() && (
        <div className="flex items-center justify-center gap-3 bg-amber-100 px-4 py-2 text-[13px] text-amber-950">
          <span><b>Sample data.</b> Nothing here is real or saved to an account.</span>
          <button onClick={() => exitDemo()} className="shrink-0 rounded-lg bg-amber-950 px-2.5 py-1 text-xs font-medium text-amber-50 hover:bg-amber-900">Exit sample</button>
        </div>
      )}

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-zinc-200/70 bg-zinc-50/85 px-4 backdrop-blur-md md:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          {offerSignIn && <button onClick={() => setAuthLink('sign-in')} className="mr-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 text-[13px] font-medium text-zinc-700 hover:border-zinc-300"><Cloud className="h-3.5 w-3.5" strokeWidth={2} />Sign in</button>}
          {lock && <button onClick={() => setLocked(true)} className="rounded-full p-2.5 text-zinc-500 hover:bg-zinc-100" aria-label="Lock now"><Lock className="h-5 w-5" strokeWidth={1.75} /></button>}
          <button onClick={() => go('history')} className={`rounded-full p-2.5 hover:bg-zinc-100 ${tab === 'history' ? 'text-zinc-900' : 'text-zinc-500'}`} aria-label="History"><ReceiptText className="h-5 w-5" strokeWidth={1.75} /></button>
          <button onClick={() => go('settings')} className={`rounded-full p-2.5 hover:bg-zinc-100 ${tab === 'settings' ? 'text-zinc-900' : 'text-zinc-500'}`} aria-label="Settings"><SettingsIcon className="h-5 w-5" strokeWidth={1.75} /></button>
        </div>
      </header>

      <main key={tab} className="screen mx-auto max-w-6xl px-4 pb-32 pt-5 md:px-8 md:pb-12 md:pt-10 lg:px-10">
        {tab === 'home' && <Home data={data} onTip={onTip} onPlan={() => setTab('plan')} onEnvelopes={() => setTab('envelopes')} onOccurrence={setOcc} />}
        {tab === 'envelopes' && <Envelopes data={data} onAdd={(preset) => setAdd({ preset })} />}
        {tab === 'dashboard' && <Dashboard data={data} />}
        {tab === 'plan' && <Plan data={data} onAdd={() => setPlanForm({})} onOccurrence={setOcc} onEdit={(p) => setPlanForm({ editing: p })} />}
        {tab === 'accounts' && <Accounts data={data} onOpen={(id) => { setHistoryAccount(id); setTab('history') }} />}
        {tab === 'history' && <History key={historyAccount ?? 'all'} data={data} accountFilter={historyAccount} onEdit={(t) => setAdd({ editing: t })} />}
        {tab === 'settings' && <Settings data={data} />}
      </main>

      {/* Mobile add button and tab bar */}
      <button onClick={() => setAdd({})} aria-label="Add entry"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-900 text-white shadow-lg shadow-zinc-900/25 transition active:scale-95 md:hidden">
        <Plus className="h-6 w-6" strokeWidth={2.5} />
      </button>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-zinc-200/80 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden" aria-label="Main">
        {PHONE_TABS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
            className={`flex min-w-0 flex-col items-center gap-1 pb-2 pt-2.5 text-[10px] font-medium min-[380px]:text-[11px] ${tab === id ? 'text-zinc-900' : 'text-zinc-400'}`}>
            <Icon className="h-[22px] w-[22px]" strokeWidth={tab === id ? 2.25 : 1.75} />{label}
          </button>
        ))}
      </nav>

      <Toaster />
      {accountSheets}
      <QuickAdd open={add !== null} onClose={() => setAdd(null)} data={data} preset={add?.preset} editing={add?.editing} />
      <PlanForm open={planForm !== null} onClose={() => setPlanForm(null)} data={data} editing={planForm?.editing} preset={planForm?.preset} />
      <OccurrenceSheet occ={occ} data={data} onClose={() => setOcc(null)} onEdit={() => { const p = occ?.planned; setOcc(null); if (p) setPlanForm({ editing: p }) }} />
    </div>
  )
}
