import { useEffect, useRef, useState } from 'react'
import { onToast, toast, type Toast } from '../lib/toast'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Counts from the last shown value to the new one, so a new entry visibly moves the number. Never runs on open. */
export function useCountUp(target: number, duration = 650): number {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = from.current
    if (duration <= 0 || reduced() || start === target) { from.current = target; setValue(target); return }
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration)
      const eased = 1 - (1 - p) ** 3
      const v = Math.round(start + (target - start) * eased)
      from.current = v
      setValue(v)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

export function Toaster() {
  const [item, setItem] = useState<(Toast & { id: number }) | null>(null)
  useEffect(() => onToast((t) => setItem({ ...t, id: Date.now() })), [])
  useEffect(() => {
    if (!item) return
    const t = setTimeout(() => setItem(null), item.undo ? 7000 : 2600)
    return () => clearTimeout(t)
  }, [item])
  if (!item) return null
  return (
    <div key={item.id} role="status" aria-live="polite"
      className="anim-fade fixed bottom-[calc(9rem+env(safe-area-inset-bottom))] left-1/2 z-[60] flex -translate-x-1/2 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-sm font-medium text-white md:bottom-8">
      <span className="truncate">{item.message}</span>
      {item.undo && (
        <button className="-my-1 shrink-0 rounded-full px-2 py-1 font-semibold underline underline-offset-2 hover:bg-white/10"
          onClick={async () => { const undo = item.undo!; setItem(null); await undo(); toast('Undone') }}>Undo</button>
      )}
    </div>
  )
}
