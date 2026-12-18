import { useEffect, useState } from 'react'
import { verifyPin } from '../lib/lock'
import type { Settings } from '../lib/types'

const ATTEMPTS = 'wallet:pinAttempts'

export function LockScreen({ lock, onUnlock }: { lock: NonNullable<Settings['lock']>; onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)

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

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 bg-gradient-to-b from-emerald-600 to-teal-700 p-6 text-white">
      <p className="text-5xl">🔒</p>
      <h1 className="text-xl font-bold">Enter your PIN</h1>
      <div className="flex h-4 gap-3" aria-live="polite" aria-label={`${pin.length} digits entered`}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < pin.length ? 'bg-white' : 'bg-white/30'}`} />)}
      </div>
      <p className="h-5 text-sm text-amber-200" role="alert">{wait > 0 ? `Try again in ${wait}s` : error}</p>
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} className="h-16 w-16 rounded-full bg-white/15 text-2xl font-semibold active:bg-white/30">{d}</button>
        ))}
        <button onClick={() => setPin(pin.slice(0, -1))} className="h-16 w-16 rounded-full text-lg" aria-label="Delete">⌫</button>
        <button onClick={() => press('0')} className="h-16 w-16 rounded-full bg-white/15 text-2xl font-semibold active:bg-white/30">0</button>
        <button onClick={() => submit(pin)} disabled={pin.length < 4} className="h-16 w-16 rounded-full bg-white text-lg font-bold text-emerald-700 disabled:opacity-40" aria-label="Unlock">OK</button>
      </div>
    </div>
  )
}
