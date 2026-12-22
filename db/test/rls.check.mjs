// Security test: one user can never read or change another user's rows.
// Needs a throwaway Postgres: TEST_DATABASE_URL=postgres://... node db/test/rls.check.mjs
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import pg from 'pg'

const url = process.env.TEST_DATABASE_URL
if (!url) { console.log('rls test: TEST_DATABASE_URL not set, skipping'); process.exit(0) }

const admin = new pg.Client({ connectionString: url })
await admin.connect()
await admin.query('drop table if exists public.records cascade; drop table if exists public._walleft_migrations')
await admin.query(readFileSync(new URL('./neon-stub.sql', import.meta.url), 'utf8'))
execFileSync('node', [new URL('../../scripts/migrate.mjs', import.meta.url).pathname], { env: { ...process.env, DATABASE_URL_UNPOOLED: url }, stdio: 'inherit' })

let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' — ' + info}`) }

// Run a query as a signed-in user, the way the Data API does.
async function as(user, sql, params = []) {
  await admin.query('begin')
  try {
    await admin.query('set local role authenticated')
    if (user) await admin.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user })])
    const r = await admin.query(sql, params)
    await admin.query('commit')
    return r
  } catch (e) {
    await admin.query('rollback')
    return { error: e.message, rows: [], rowCount: 0 }
  }
}
async function asAnon(sql) {
  await admin.query('begin')
  try { await admin.query('set local role anonymous'); const r = await admin.query(sql); await admin.query('commit'); return r }
  catch (e) { await admin.query('rollback'); return { error: e.message, rows: [] } }
}

const row = (kind, id, data, updated) => [kind, id, JSON.stringify(data), updated]
const ins = 'insert into public.records (kind, id, data, updated_at) values ($1, $2, $3, $4)'
const upsert = `insert into public.records (kind, id, data, updated_at) values ($1, $2, $3, $4)
  on conflict (user_id, kind, id) do update set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted`

check('Alice can save her own row', !(await as('alice', ins, row('txns', 't1', { amount: 50000, note: 'Rent' }, 1000))).error)
check('Bob can save his own row', !(await as('bob', ins, row('txns', 't1', { amount: 999 }, 1000))).error)
const aliceSees = await as('alice', 'select user_id, id, data from public.records')
check('Alice only sees her own rows', aliceSees.rows.length === 1 && aliceSees.rows[0].user_id === 'alice', JSON.stringify(aliceSees.rows))
const bobSees = await as('bob', "select * from public.records where user_id = 'alice'")
check("Bob can't read Alice's rows even by asking for them", bobSees.rows.length === 0, JSON.stringify(bobSees.rows))
const bobUpd = await as('bob', "update public.records set data = '{\"amount\":1}' where user_id = 'alice'")
check("Bob can't change Alice's rows", bobUpd.rowCount === 0)
const bobDel = await as('bob', "delete from public.records where user_id = 'alice'")
check("Bob can't delete Alice's rows", bobDel.rowCount === 0)
const spoof = await as('bob', "insert into public.records (user_id, kind, id, data, updated_at) values ('alice', 'txns', 'x', '{}', 1)")
check("Bob can't write a row into Alice's account", !!spoof.error, 'insert was allowed')
const steal = await as('bob', "update public.records set user_id = 'bob' where user_id = 'alice'")
check("Bob can't move Alice's rows to himself", steal.rowCount === 0 || !!steal.error)
const noUser = await as(null, 'select * from public.records')
check('Signed-out requests see nothing', noUser.rows.length === 0 && !noUser.error ? true : !!noUser.error)
const anon = await asAnon('select * from public.records')
check('The anonymous role has no access at all', !!anon.error, JSON.stringify(anon.rows))

// Newest edit wins.
await as('alice', upsert, row('txns', 't1', { amount: 60000 }, 3000))
await as('alice', upsert, row('txns', 't1', { amount: 1 }, 2000))
const latest = await as('alice', "select data from public.records where id = 't1'")
check('An older edit never overwrites a newer one', latest.rows[0]?.data.amount === 60000, JSON.stringify(latest.rows))

// Limits.
const big = await as('alice', ins, row('txns', 'big', { note: 'x'.repeat(20000) }, 1))
check('Oversized rows are refused', !!big.error)
const badKind = await as('alice', ins, row('passwords', 'p', {}, 1))
check('Unknown kinds of data are refused', !!badKind.error)

// Account deletion removes everything of that user, and nothing of anyone else.
await as('alice', 'delete from public.records')
const left = await admin.query("select user_id, count(*)::int as n from public.records group by user_id order by user_id")
check("Deleting Alice's data leaves only Bob's", JSON.stringify(left.rows) === JSON.stringify([{ user_id: 'bob', n: 1 }]), JSON.stringify(left.rows))

await admin.end()
console.log(failed ? `\n${failed} security check(s) failed` : '\nAll security checks passed')
process.exit(failed ? 1 : 0)
