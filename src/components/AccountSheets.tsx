import { useEffect, useState } from 'react'
import { Cloud, CloudOff, LogOut, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { chooseLink, cancelLink, deleteAccount, getAccountState, onAccountState, signIn, signOut, syncNow, type AccountState } from '../cloud/account'
import { friendlyError, requestPasswordReset, resetPassword, sendVerification } from '../cloud/neon'
import { toast } from '../lib/toast'
import { Button, Card, CardHeader, Field, inputCls, Notice, Sheet } from './ui'

export function useAccount(): AccountState {
  const [s, setS] = useState(getAccountState)
  useEffect(() => onAccountState(setS), [])
  return s
}

function ago(t: number | null): string {
  if (!t) return 'not yet'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

/** Plain-language privacy notice (Philippine Data Privacy Act of 2012). */
export function PrivacySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Privacy notice">
      <div className="space-y-3 text-[14px] leading-relaxed text-zinc-700">
        <p><b>What we keep.</b> Your email, a scrambled form of your password (we can’t read it), and the entries you make: accounts, amounts, categories, notes and plans.</p>
        <p><b>Why.</b> Only to keep your Walleft the same on your phone and computer. No ads, no selling, no sharing with anyone.</p>
        <p><b>Who can see it.</b> Only you, after signing in. The database itself refuses to show one person’s entries to anyone else. Your PIN never leaves your device.</p>
        <p><b>Where.</b> On Neon’s servers in Singapore, sent over encrypted connections.</p>
        <p><b>Your rights.</b> Under the Data Privacy Act of 2012 you can see, download, correct or delete your data. Use Save backup or Export CSV in Settings to download it, and Delete account to erase it from our servers.</p>
        <p><b>Using Walleft without an account</b> keeps everything on your device only, as before.</p>
      </div>
    </Sheet>
  )
}

type Mode = 'sign-in' | 'sign-up' | 'forgot' | 'reset' | 'verify'

export function AuthSheet({ open, onClose, initialMode = 'sign-in' }: { open: boolean; onClose: () => void; initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [privacy, setPrivacy] = useState(false)
  useEffect(() => { if (open) { setMode(initialMode); setError(''); setInfo('') } }, [open, initialMode])
  const close = () => { setPassword(''); setError(''); setInfo(''); onClose() }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setInfo('')
    if (mode !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email.')
    if ((mode === 'sign-up' || mode === 'reset') && password.length < 8) return setError('Use a password with at least 8 characters.')
    if (mode === 'sign-up' && !agree) return setError('Please read and accept the privacy notice.')
    setBusy(true)
    try {
      if (mode === 'forgot') {
        await requestPasswordReset(email.trim().toLowerCase())
        setInfo('If that email has an account, a reset link is on its way. Check your inbox.')
      } else if (mode === 'reset') {
        const token = new URLSearchParams(location.search).get('token') ?? ''
        await resetPassword(token, password)
        history.replaceState(null, '', '/')
        setPassword(''); setMode('sign-in'); setInfo('Password changed. Sign in with your new password.')
      } else if (mode === 'verify') {
        await sendVerification(email.trim().toLowerCase())
        setInfo('Sent again. Check your inbox and spam folder.')
      } else {
        const r = await signIn(mode, email, password)
        setPassword('')
        if (r === 'verify-email') { setMode('verify'); return }
        close()
        if (r === 'linked') toast('Signed in. Your entries are synced.')
      }
    } catch (err) {
      setError(err instanceof Error && /linked to a different account/.test(err.message) ? err.message : friendlyError(err))
    } finally { setBusy(false) }
  }

  const titles: Record<Mode, string> = { 'sign-in': 'Sign in', 'sign-up': 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password', verify: 'Confirm your email' }
  return (
    <Sheet open={open} onClose={close} title={titles[mode]}>
      <form className="space-y-4" onSubmit={submit} noValidate>
        {(mode === 'sign-in' || mode === 'sign-up') && <p className="text-[14px] leading-relaxed text-zinc-600">Use the same account on your phone and computer. Your entries stay private to you.</p>}
        {mode === 'verify' && <p className="text-[14px] leading-relaxed text-zinc-600">We sent a link to <b>{email}</b>. Open it to confirm your email, then come back and sign in.</p>}
        {mode !== 'reset' && (
          <Field label="Email"><input type="email" autoComplete="email" inputMode="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} disabled={mode === 'verify'} /></Field>
        )}
        {(mode === 'sign-in' || mode === 'sign-up' || mode === 'reset') && (
          <Field label={mode === 'sign-in' ? 'Password' : 'New password'} hint={mode === 'sign-in' ? undefined : 'At least 8 characters. Don’t reuse your bank or email password.'}>
            <input type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
          </Field>
        )}
        {mode === 'sign-up' && (
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-zinc-600">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-zinc-900" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I’ve read the <button type="button" className="font-medium text-zinc-900 underline underline-offset-2" onClick={() => setPrivacy(true)}>privacy notice</button>.</span>
          </label>
        )}
        {(mode === 'sign-up' || mode === 'sign-in') && (
          <div className="flex gap-2.5 rounded-xl bg-zinc-50 p-3 text-[12.5px] leading-relaxed text-zinc-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900" />
            <p>Walleft will never ask for your OTP, PIN or bank login.</p>
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        {info && <Notice tone="success">{info}</Notice>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Please wait…' : { 'sign-in': 'Sign in', 'sign-up': 'Create account', forgot: 'Send reset link', reset: 'Save new password', verify: 'Send the link again' }[mode]}
        </Button>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px]">
          {mode === 'sign-in' && <><button type="button" className="font-medium text-zinc-900" onClick={() => setMode('sign-up')}>Create an account</button><button type="button" className="text-zinc-500" onClick={() => setMode('forgot')}>Forgot password?</button></>}
          {mode !== 'sign-in' && <button type="button" className="font-medium text-zinc-900" onClick={() => { setMode('sign-in'); setError(''); setInfo('') }}>{mode === 'sign-up' ? 'I already have an account' : 'Back to sign in'}</button>}
        </div>
      </form>
      <PrivacySheet open={privacy} onClose={() => setPrivacy(false)} />
    </Sheet>
  )
}

/** Shown when both this device and the account already have entries. */
export function LinkChoiceSheet() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pick = async (c: 'merge' | 'replace') => {
    setBusy(true); setError('')
    try { await chooseLink(c); toast(c === 'merge' ? 'Entries combined and synced.' : 'Now showing your account’s entries.') } catch (e) { setError(friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet open={acc.status === 'ask'} onClose={() => { if (!busy) cancelLink() }} title="You have entries in both places">
      <div className="space-y-3">
        <p className="text-[14px] leading-relaxed text-zinc-600">This device and your account both have entries. What should Walleft keep?</p>
        <button disabled={busy} onClick={() => pick('merge')} className="w-full rounded-2xl border border-zinc-900 p-4 text-left transition hover:bg-zinc-50 disabled:opacity-60">
          <p className="text-sm font-semibold">Combine both (recommended)</p>
          <p className="mt-0.5 text-[13px] text-zinc-500">Keeps every entry from this device and from your account. Categories with the same name become one.</p>
        </button>
        <button disabled={busy} onClick={() => pick('replace')} className="w-full rounded-2xl border border-zinc-200 p-4 text-left transition hover:bg-zinc-50 disabled:opacity-60">
          <p className="text-sm font-semibold">Use my account’s entries</p>
          <p className="mt-0.5 text-[13px] text-zinc-500">Removes this device’s entries and shows only what’s in your account. Save a backup first if unsure.</p>
        </button>
        {error && <Notice tone="error">{error}</Notice>}
        <Button kind="ghost" className="w-full" disabled={busy} onClick={() => cancelLink()}>Cancel and stay signed out</Button>
      </div>
    </Sheet>
  )
}

function SignOutSheet({ open, onClose, everywhere }: { open: boolean; onClose: () => void; everywhere: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Sheet open={open} onClose={() => { setError(''); onClose() }} title={everywhere ? 'Sign out of all devices?' : 'Sign out?'}>
      <div className="space-y-4">
        <p className="text-[14px] leading-relaxed text-zinc-600">
          {everywhere ? 'Every phone and computer signed in to your account will be signed out. ' : ''}
          Your entries are saved in your account, and will be removed from this device so no one else using it can see them. Sign in again any time to get them back.
        </p>
        {error && <Notice tone="error">{error}</Notice>}
        <Button kind="danger" className="w-full" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await signOut(everywhere) } catch (e) { setError((e as Error).message); setBusy(false) } }}>
          <LogOut className="h-4 w-4" />{busy ? 'Signing out…' : 'Sign out'}
        </Button>
      </div>
    </Sheet>
  )
}

function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => { setPassword(''); setError(''); onClose() }
  return (
    <Sheet open={open} onClose={close} title="Delete your account?">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError('')
        try {
          const r = await deleteAccount(password)
          close()
          toast(r === 'deleted' ? 'Account deleted. Your entries stay on this device only.' : 'Your synced data was erased. Finish deleting the login from the link in your email.')
        } catch (err) { setError(friendlyError(err)) } finally { setBusy(false) }
      }}>
        <p className="text-[14px] leading-relaxed text-zinc-600">This erases your account and every entry saved in it from our servers. It can’t be undone. Entries on this device stay here, offline only.</p>
        <Field label="Enter your password to confirm"><input type="password" autoComplete="current-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button kind="danger" type="submit" className="w-full" disabled={busy || !password}><Trash2 className="h-4 w-4" />{busy ? 'Deleting…' : 'Delete account'}</Button>
      </form>
    </Sheet>
  )
}

/** The "Account and sync" card in Settings. */
export function AccountCard() {
  const acc = useAccount()
  const [auth, setAuth] = useState<null | 'sign-in' | 'sign-up'>(null)
  const [out, setOut] = useState<null | 'one' | 'all'>(null)
  const [del, setDel] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t) }, [])
  if (acc.status === 'unavailable') return null
  const signedIn = acc.email && acc.status !== 'signed-out'

  return (
    <Card>
      <CardHeader title="Account and sync" subtitle={signedIn ? 'Your entries are the same on every device you sign in to.' : 'Optional. Sign in to use Walleft on your phone and computer with the same entries.'} />
      {acc.error && <div className="mb-3"><Notice tone="warning">{acc.error}</Notice></div>}
      {signedIn ? (
        <>
          <div className="flex items-center gap-3 rounded-xl bg-zinc-50 p-3.5">
            {acc.status === 'offline' ? <CloudOff className="h-5 w-5 shrink-0 text-zinc-500" /> : <Cloud className="h-5 w-5 shrink-0 text-zinc-900" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{acc.email}</p>
              <p className="text-[13px] text-zinc-500" aria-live="polite">
                {acc.status === 'syncing' || acc.status === 'checking' ? 'Syncing…' : acc.status === 'offline' ? 'Offline. Changes will sync when you’re back online.' : `Synced ${ago(acc.lastSyncedAt)}`}
              </p>
            </div>
            <Button size="sm" kind="outline" disabled={acc.status === 'syncing'} onClick={() => syncNow()}><RefreshCw className={`h-3.5 w-3.5 ${acc.status === 'syncing' ? 'animate-spin' : ''}`} />Sync now</Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" kind="outline" onClick={() => setOut('one')}><LogOut className="h-3.5 w-3.5" />Sign out</Button>
            <Button size="sm" kind="ghost" onClick={() => setOut('all')}>Sign out of all devices</Button>
            <Button size="sm" kind="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setDel(true)}>Delete account</Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setAuth('sign-up')}>Create account</Button>
          <Button size="sm" kind="outline" onClick={() => setAuth('sign-in')}>Sign in</Button>
        </div>
      )}
      <button className="mt-3 text-[13px] text-zinc-500 underline underline-offset-2 hover:text-zinc-900" onClick={() => setPrivacy(true)}>Privacy notice</button>
      <AuthSheet open={auth !== null} onClose={() => setAuth(null)} initialMode={auth ?? 'sign-in'} />
      <SignOutSheet open={out !== null} onClose={() => setOut(null)} everywhere={out === 'all'} />
      <DeleteAccountSheet open={del} onClose={() => setDel(false)} />
      <PrivacySheet open={privacy} onClose={() => setPrivacy(false)} />
    </Card>
  )
}
