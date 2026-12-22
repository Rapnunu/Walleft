// Deletes the signed-in person's Walleft login (and any synced rows left).
// Neon Auth doesn't let a browser delete its own login, so this runs on the
// server with the project's Neon API key, which never reaches the browser.
//
// Security: the caller must send their own valid sign-in token (checked against
// Neon Auth's public keys). The account deleted is always the token's owner.
import { createRemoteJWKSet, jwtVerify } from 'jose'
import pg from 'pg'

const ALLOWED_ORIGINS = new Set(['https://walleft.vercel.app', 'https://wallet-ivory-theta.vercel.app'])
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
let jwks

export async function POST(request) {
  const origin = request.headers.get('origin')
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(403, { code: 'BAD_ORIGIN' })
  const { NEON_AUTH_JWKS_URL, NEON_API_KEY, NEON_PROJECT_ID } = process.env
  const dbUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
  if (!NEON_AUTH_JWKS_URL) return json(501, { code: 'NOT_CONFIGURED' })

  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  let sub
  try {
    jwks ??= createRemoteJWKSet(new URL(NEON_AUTH_JWKS_URL))
    const { payload } = await jwtVerify(token, jwks, { clockTolerance: 30 })
    sub = typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return json(401, { code: 'NOT_SIGNED_IN' })
  }
  if (!sub || !/^[\w-]{1,64}$/.test(sub)) return json(401, { code: 'NOT_SIGNED_IN' })

  // 1. Synced rows (the app also does this first; repeated here in case it was interrupted).
  if (dbUrl) {
    const client = new pg.Client({ connectionString: dbUrl, ssl: dbUrl.includes('sslmode=disable') ? false : { rejectUnauthorized: true } })
    try { await client.connect(); await client.query('delete from public.records where user_id = $1', [sub]) } catch { return json(502, { code: 'DATA_DELETE_FAILED' }) } finally { await client.end().catch(() => {}) }
  }

  // 2. The login itself, through the Neon API.
  if (!NEON_API_KEY || !NEON_PROJECT_ID) return json(501, { code: 'LOGIN_DELETE_NOT_CONFIGURED' })
  const api = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(NEON_PROJECT_ID)}`
  const headers = { authorization: `Bearer ${NEON_API_KEY}`, accept: 'application/json' }
  try {
    const branches = await fetch(`${api}/branches`, { headers }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    const branch = (branches.branches ?? []).find((b) => b.default) ?? (branches.branches ?? []).find((b) => b.primary)
    if (!branch) return json(502, { code: 'LOGIN_DELETE_FAILED' })
    const r = await fetch(`${api}/branches/${branch.id}/auth/users/${encodeURIComponent(sub)}`, { method: 'DELETE', headers })
    if (!r.ok && r.status !== 404) return json(502, { code: 'LOGIN_DELETE_FAILED' })
  } catch {
    return json(502, { code: 'LOGIN_DELETE_FAILED' })
  }
  return json(200, { deleted: true })
}

export function GET() {
  return json(405, { code: 'METHOD_NOT_ALLOWED' })
}
