import { useEffect, useState } from 'react'
import { ArrowRight, Delete } from 'lucide-react'
import { verifyPin } from '../lib/lock'
import { LogoMark } from '../components/icons'
import type { Settings } from '../lib/types'

const ATTEMPTS = 'wallet:pinAttempts'

export function LockScreen({ lock, onUnlock }: { lock: NonNullable<Settings['lock']>; onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const [shakes, setShakes] = useState(0)

  useEffect(() => {
    const t = setInterval(() => {
      const { until = 0 } = JSON.parse(localStorage.getItem(ATTEMPTS) ?? '{}')
      setWait(Math.max(0, Math.ceil((until - Date.now()) / 1000)))
    }, 500)
    return () => clearInterval(t)
  }, [])

  async function submit(value: string) {
    if (wait > 0) return
    if (await verifyPin(value, lock)) {
      localStorage.removeItem(ATTEMPTS)
      onUnlock()
      return
    }
    // After 5 wrong tries, wait 30s, then double each time.
    const state = JSON.parse(localStorage.getItem(ATTEMPTS) ?? '{"count":0}')
    const count = (state.count ?? 0) + 1
    const until = count >= 5 ? Date.now() + 30_000 * 2 ** (count - 5) : 0
    localStorage.setItem(ATTEMPTS, JSON.stringify({ count, until }))
    setError(count >= 5 ? 'Too many tries. Please wait.' : 'Wrong PIN.')
    setShakes((n) => n + 1)
    setPin('')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
      else if (e.key === 'Enter' && pin.length >= 4) submit(pin)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const press = (d: string) => {
    if (wait > 0) return
    const next = (pin + d).slice(0, 8)
    setPin(next)
    setError('')
    if (next.length === 8) submit(next)
  }

  const key = 'h-16 w-16 rounded-xl text-2xl font-medium tabular-nums transition-colors sm:h-[68px] sm:w-[68px]'
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-white p-6">
      <div className="flex w-full max-w-xs flex-col items-center gap-7">
        <LogoMark className="h-12 w-12" />
        <div className="text-center">
          <h1 className="text-xl font-semibold">Walleft is locked</h1>
          <p className="mt-1 text-sm text-zinc-500">Enter your PIN, or type it on your keyboard.</p>
        </div>
        <div key={shakes} className={`flex h-4 gap-3 ${shakes ? 'anim-shake' : ''}`} aria-live="polite" aria-label={`${pin.length} digits entered`}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full transition-colors ${i < pin.length ? 'bg-zinc-900' : 'bg-zinc-300'}`} />)}
        </div>
        <p className="-my-3 h-5 text-sm text-red-600" role="alert">{wait > 0 ? `Try again in ${wait}s` : error}</p>
        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} onClick={() => press(d)} className={`${key} hover:bg-zinc-100 active:bg-zinc-200`}>{d}</button>
          ))}
          <button onClick={() => setPin(pin.slice(0, -1))} className={`${key} inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900`} aria-label="Delete"><Delete className="h-6 w-6" strokeWidth={1.75} /></button>
          <button onClick={() => press('0')} className={`${key} hover:bg-zinc-100 active:bg-zinc-200`}>0</button>
          <button onClick={() => submit(pin)} disabled={pin.length < 4} className={`${key} inline-flex items-center justify-center bg-emerald-600 text-white disabled:bg-zinc-200 disabled:text-zinc-500`} aria-label="Unlock"><ArrowRight className="h-6 w-6" /></button>
        </div>
      </div>
    </div>
  )
}
