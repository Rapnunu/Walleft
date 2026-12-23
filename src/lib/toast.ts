export interface Toast { message: string; /** Offers an Undo button. */ undo?: () => Promise<void> }
type Listener = (toast: Toast) => void
const listeners = new Set<Listener>()

/** Show a short confirmation at the bottom of the screen. */
export function toast(message: string, undo?: Toast['undo']): void {
  listeners.forEach((l) => l({ message, undo }))
}

export function onToast(l: Listener): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
