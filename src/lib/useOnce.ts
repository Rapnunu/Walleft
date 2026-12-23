import { useRef } from 'react'

/** Wraps a save so that a double tap can't run it twice: calls made while it is still running are ignored. */
export function useOnce() {
  const busy = useRef(false)
  return async (run: () => Promise<unknown>): Promise<void> => {
    if (busy.current) return
    busy.current = true
    try { await run() } finally { busy.current = false }
  }
}
