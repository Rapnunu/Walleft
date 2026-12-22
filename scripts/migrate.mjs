// Applies database migrations during the Vercel build.
// Runs only when the build has the database address (Vercel Production and Preview);
// local builds and CI skip it. The address is never printed or sent to the browser.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

// The app shows sign-in only when this build confirmed the database is ready.
const READY = new URL('../node_modules/.walleft-db-ready', import.meta.url).pathname
rmSync(READY, { force: true })

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
if (!url) {
  console.log('migrate: no database configured, skipping')
  process.exit(0)
}

const dir = new URL('../db/migrations/', import.meta.url).pathname
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
const client = new pg.Client({ connectionString: url, ssl: url.includes('sslmode=disable') ? false : { rejectUnauthorized: true } })
try {
  await client.connect()
  await client.query('create table if not exists public._walleft_migrations (name text primary key, applied_at timestamptz not null default now())')
  await client.query('revoke all on public._walleft_migrations from public')
  // The Neon Data API creates the "authenticated" role when it is switched on.
  // Until then, skip instead of failing the build, so the app still deploys.
  const role = await client.query("select 1 from pg_roles where rolname = 'authenticated'")
  if (role.rowCount === 0) {
    console.warn('migrate: the Neon Data API is not enabled yet (no "authenticated" role); skipping database setup')
    await client.end()
    process.exit(0)
  }
  const done = new Set((await client.query('select name from public._walleft_migrations')).rows.map((r) => r.name))
  for (const f of files) {
    if (done.has(f)) continue
    const sql = readFileSync(join(dir, f), 'utf8')
    await client.query('begin')
    try {
      await client.query(sql)
      await client.query('insert into public._walleft_migrations (name) values ($1)', [f])
      await client.query('commit')
      console.log(`migrate: applied ${f}`)
    } catch (e) {
      await client.query('rollback')
      throw new Error(`migration ${f} failed: ${e.message}`)
    }
  }
  console.log('migrate: up to date')
  writeFileSync(READY, new Date().toISOString())
} finally {
  await client.end().catch(() => {})
}
