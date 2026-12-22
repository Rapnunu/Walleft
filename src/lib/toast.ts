type Listener = (message: string) => void
const listeners = new Set<Listener>()

/** Show a short confirmation at the bottom of the screen. */
export function toast(message: string): void {
  listeners.forEach((l) => l(message))
}

export function onToast(l: Listener): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
