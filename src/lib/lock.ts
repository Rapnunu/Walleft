// App lock: a PIN is never stored, only a salted PBKDF2 hash of it.
// This stops someone who picks up an unlocked phone; it is not encryption of the data.

const ITERATIONS = 310_000

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return toB64(bits)
}

export async function hashPin(pin: string): Promise<{ salt: string; hash: string; iterations: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  return { salt: toB64(salt), hash: await derive(pin, salt, ITERATIONS), iterations: ITERATIONS }
}

export async function verifyPin(pin: string, lock: { salt: string; hash: string; iterations: number }): Promise<boolean> {
  const got = await derive(pin, fromB64(lock.salt), lock.iterations)
  // Constant-time comparison.
  if (got.length !== lock.hash.length) return false
  let diff = 0
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ lock.hash.charCodeAt(i)
  return diff === 0
}

export function validPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin)
}
