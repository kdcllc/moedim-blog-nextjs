'use strict'
// Tests for the new-post newsletter sender: api/src/lib/notify.mjs (parsePostDate, planRun, postUrl, createSentStore,
// runNotify) against a fake mailer, an in-memory table, fake subscribers and an injected clock/sleep, plus the CLI
// api/scripts/notify-subscribers.mjs (argument and environment handling, error output, secret hygiene).
// Read-only for the repo; scratch copies only under os.tmpdir(); no network.
// CONTACT_TEST_ROOT points at an alternate repo copy (mutation checks).
// Run: node --test scripts/newsletter.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.CONTACT_TEST_ROOT ? path.resolve(process.env.CONTACT_TEST_ROOT) : REAL_ROOT
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let notify, tokens, mailerLib
before(async () => {
  notify = await imp('api/src/lib/notify.mjs')
  tokens = await imp('api/src/lib/tokens.mjs')
  mailerLib = await imp('api/src/lib/mailer.mjs')
})

// ---------------------------------------------------------------- fakes
const T0 = Date.UTC(2026, 5, 1, 12, 0)
const notFound = () => Object.assign(new Error('nf'), { statusCode: 404 })
function fakeTable() {
  const rows = new Map()
  const t = {
    rows,
    ops: [],
    async getEntity(pk, rk) {
      const e = rows.get(`${pk}|${rk}`)
      if (!e) throw notFound()
      return { ...e }
    },
    async upsertEntity(e) {
      t.ops.push(['upsert', e.partitionKey, e.rowKey])
      rows.set(`${e.partitionKey}|${e.rowKey}`, { ...e })
    },
    async *listEntities({ queryOptions } = {}) {
      const pk = /PartitionKey eq '([^']+)'/.exec(queryOptions?.filter ?? '')?.[1]
      for (const e of [...rows.values()]) if (!pk || e.partitionKey === pk) yield { ...e }
    },
  }
  return t
}

const KEYS = { a: 'a'.repeat(64), b: 'b'.repeat(64), c: 'c'.repeat(64) }
const SUBS = [
  { email: 'alice@example.com', key: KEYS.a },
  { email: 'bob@example.com', key: KEYS.b },
  { email: 'carol@example.com', key: KEYS.c },
]
const CONFIG = { siteUrl: 'https://moedim.dev/', mailFrom: 'noreply@moedim.dev', unsubKey: 'unsub-key' }
const OLD = { slug: 'old', title: 'Old', description: 'o', date: '2024/1/1' }
const NEW = { slug: 'new', title: 'New <post>', description: 'About & more', date: '2024/2/1' }

function harness({ posts = [OLD, NEW], subs = SUBS, seeded = [OLD.slug], send, live = () => true, sweepFails = false } = {}) {
  const table = fakeTable()
  const calls = { sweepPending: 0, sweepRate: 0, sleeps: [], sent: [], logs: [] }
  const clock = { t: T0 }
  const sentStore = notify.createSentStore({ table, now: () => clock.t })
  const seedRecords = async (slugs) => {
    for (const slug of slugs) await sentStore.upsertPost({ slug, title: slug, done: true, recipients: 0 })
  }
  const subscribers = {
    listConfirmed: async () => [...subs],
    sweepExpiredPending: async () => {
      calls.sweepPending++
      if (sweepFails) throw Object.assign(new Error('secret detail'), { statusCode: 503 })
    },
  }
  const mailer = {
    send: async (m) => {
      if (send) await send(m)
      calls.sent.push(m)
    },
  }
  const run = (over = {}) =>
    notify.runNotify({
      posts,
      sentStore: over.sentStore ?? sentStore,
      subscribers,
      mailer,
      isLive: async (url) => live(url),
      sweepRateLimits: async () => {
        calls.sweepRate++
        if (sweepFails) throw new Error('rl')
      },
      config: CONFIG,
      maxSends: 6,
      spacingMs: 13000,
      sleep: async (ms) => calls.sleeps.push(ms),
      log: (...a) => calls.logs.push(a),
      ...over,
    })
  return { table, calls, sentStore, seedRecords, run, ready: () => seedRecords(seeded) }
}
const recipients = (calls) => calls.sent.map((m) => m.recipients.to[0].address)

// ---------------------------------------------------------------- pure helpers
describe('parsePostDate / postUrl', () => {
  test('parses YYYY/M/D as UTC midnight and orders numerically', () => {
    assert.equal(notify.parsePostDate('2024/1/5').toISOString(), '2024-01-05T00:00:00.000Z')
    assert.equal(notify.parsePostDate('2024/12/05').toISOString(), '2024-12-05T00:00:00.000Z')
    assert.ok(notify.parsePostDate('2024/1/5') < notify.parsePostDate('2024/12/05'))
    assert.ok(notify.parsePostDate('2024/9/30') < notify.parsePostDate('2024/10/1'))
  })
  test('a Date passes through and junk is an invalid date', () => {
    const d = new Date(5)
    assert.equal(notify.parsePostDate(d), d)
    assert.ok(Number.isNaN(notify.parsePostDate('not a date').getTime()))
  })
  test('postUrl joins without a double slash', () => {
    assert.equal(notify.postUrl('https://moedim.dev/', 'p'), 'https://moedim.dev/posts/p')
    assert.equal(notify.postUrl('https://moedim.dev///', 'p'), 'https://moedim.dev/posts/p')
    assert.equal(notify.postUrl('https://moedim.dev', 'p'), 'https://moedim.dev/posts/p')
  })
  test('maskEmail keeps the first letter and the domain only', () => {
    assert.equal(notify.maskEmail('alice@example.com'), 'a***@example.com')
    assert.equal(notify.maskEmail('nope'), '***')
  })
})

describe('planRun', () => {
  const p = (slug, date) => ({ slug, date })
  test('an empty or missing records map is a seed run with nothing pending', () => {
    assert.deepEqual(notify.planRun({ posts: [p('a', '2024/1/1')], records: new Map() }), { seed: true, pending: [] })
    assert.deepEqual(notify.planRun({ posts: [p('a', '2024/1/1')], records: undefined }), { seed: true, pending: [] })
  })
  test('pending excludes done posts and keeps unrecorded and not-done ones', () => {
    const records = new Map([['a', { done: true }], ['b', { done: false }]])
    const plan = notify.planRun({ posts: [p('a', '2024/1/1'), p('b', '2024/1/2'), p('c', '2024/1/3')], records })
    assert.equal(plan.seed, false)
    assert.deepEqual(plan.pending.map((x) => x.slug), ['b', 'c'])
  })
  test('orders by date (numerically), then slug', () => {
    const records = new Map([['zz', { done: true }]])
    const plan = notify.planRun({
      posts: [p('late', '2024/12/05'), p('b', '2024/1/5'), p('a', '2024/1/5'), p('mid', '2024/2/1')],
      records,
    })
    assert.deepEqual(plan.pending.map((x) => x.slug), ['a', 'b', 'mid', 'late'])
  })
  test('posts with unparseable dates sort after dated posts, then by slug', () => {
    const records = new Map([['zz', { done: true }]])
    const plan = notify.planRun({
      posts: [p('n2', 'junk'), p('dated', '2030/1/1'), p('n1', undefined), p('n0', 'junk')],
      records,
    })
    assert.deepEqual(plan.pending.map((x) => x.slug), ['dated', 'n0', 'n1', 'n2'])
  })
})

// ---------------------------------------------------------------- runNotify
describe('runNotify: seed', () => {
  test('a first run records every post as done and sends nothing', async () => {
    const h = harness({ seeded: [] })
    const s = await h.run()
    assert.deepEqual(s, { seeded: 2, posts: 0, sent: 0, failed: 0, throttled: false, remaining: 0 })
    assert.equal(h.calls.sent.length, 0)
    assert.equal((await h.sentStore.getPost('old')).done, true)
    assert.equal((await h.sentStore.getPost('new')).done, true)
    assert.equal(h.calls.sweepPending, 1)
    assert.equal(h.calls.sweepRate, 1)
  })
  test('dry-run seed writes nothing', async () => {
    const h = harness({ seeded: [] })
    const s = await h.run({ dryRun: true })
    assert.equal(s.seeded, 2)
    assert.equal(h.table.ops.length, 0)
    assert.equal(h.calls.sweepPending + h.calls.sweepRate, 0)
  })
})

describe('runNotify: sending', () => {
  test('sends the new post to every confirmed subscriber once and marks it done', async () => {
    const h = harness()
    await h.ready()
    const s = await h.run()
    assert.deepEqual(s, { seeded: 0, posts: 1, sent: 3, failed: 0, throttled: false, remaining: 0 })
    assert.deepEqual(recipients(h.calls).sort(), SUBS.map((x) => x.email).sort())
    const rec = await h.sentStore.getPost('new')
    assert.deepEqual([rec.done, rec.recipients], [true, 3])
    for (const x of SUBS) assert.equal(await h.sentStore.hasDelivery('new', x.key), true)
    assert.equal(h.calls.sweepPending, 1)
    assert.equal(h.calls.sweepRate, 1)
  })

  test('messages carry the post link and verifiable List-Unsubscribe headers', async () => {
    const h = harness({ subs: [SUBS[0]] })
    await h.ready()
    await h.run()
    const m = h.calls.sent[0]
    assert.match(m.content.plainText, /https:\/\/moedim\.dev\/posts\/new/)
    assert.doesNotMatch(m.content.plainText, /moedim\.dev\/\/posts/)
    assert.equal(m.content.subject, 'New post: New <post>')
    assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
    const url = /^<(.+)>$/.exec(m.headers['List-Unsubscribe'])[1]
    assert.match(url, /^https:\/\/moedim\.dev\/api\/unsubscribe\?token=/)
    const token = new URL(url).searchParams.get('token')
    assert.equal(tokens.verifyUnsubToken(token, 'unsub-key'), KEYS.a)
    assert.equal(tokens.verifyUnsubToken(token, 'other-key'), null)
  })

  test('a run after completion sends nothing', async () => {
    const h = harness()
    await h.ready()
    await h.run()
    const again = await h.run()
    assert.equal(again.sent, 0)
    assert.equal(again.posts, 0)
    assert.equal(h.calls.sent.length, 3)
  })

  test('maxSends caps a run, sleeps spacingMs between sends, and the next run resumes without duplicates', async () => {
    const h = harness()
    await h.ready()
    const first = await h.run({ maxSends: 2 })
    assert.deepEqual([first.sent, first.remaining, first.throttled], [2, 1, false])
    assert.deepEqual(h.calls.sleeps, [13000])
    assert.equal((await h.sentStore.getPost('new')).done, false)
    const second = await h.run({ maxSends: 2 })
    assert.deepEqual([second.sent, second.remaining], [1, 0])
    assert.equal((await h.sentStore.getPost('new')).done, true)
    const all = recipients(h.calls)
    assert.equal(all.length, 3)
    assert.equal(new Set(all).size, 3)
  })

  test('maxSends counts failed attempts', async () => {
    const h = harness({ send: async (m) => { if (m.recipients.to[0].address === 'alice@example.com') throw new Error('bad') } })
    await h.ready()
    const s = await h.run({ maxSends: 2 })
    assert.deepEqual([s.sent, s.failed, s.remaining], [1, 1, 1])
    assert.equal(h.calls.sent.length, 1)
  })

  test('MailThrottledError stops the run, leaves the post open and a rerun sends only the rest', async () => {
    let n = 0
    const h = harness({ send: async () => { if (++n === 2) throw new mailerLib.MailThrottledError(new Error('429')) } })
    await h.ready()
    const first = await h.run()
    assert.deepEqual([first.sent, first.throttled, first.failed, first.remaining], [1, true, 0, 2])
    assert.equal((await h.sentStore.getPost('new')).done, false)
    const second = await h.run()
    assert.deepEqual([second.sent, second.throttled, second.remaining], [2, false, 0])
    const all = recipients(h.calls)
    assert.equal(new Set(all).size, 3)
    assert.equal(all.length, 3)
    assert.equal((await h.sentStore.getPost('new')).done, true)
  })

  test('a non-throttle failure records a failed delivery row and the post still completes', async () => {
    const h = harness({ send: async (m) => { if (m.recipients.to[0].address === 'bob@example.com') throw Object.assign(new Error('x'), { statusCode: 400 }) } })
    await h.ready()
    const s = await h.run()
    assert.deepEqual([s.sent, s.failed, s.throttled, s.remaining], [2, 1, false, 0])
    assert.equal(h.table.rows.get(`d-new|${KEYS.b}`).failed, true)
    assert.equal(h.table.rows.get(`d-new|${KEYS.a}`).failed, false)
    assert.equal((await h.sentStore.getPost('new')).done, true)
    const again = await h.run()
    assert.equal(again.sent, 0)
  })

  test('a recordDelivery failure after a successful send still counts as sent and writes no failed row', async () => {
    const h = harness({ subs: [SUBS[0]] })
    await h.ready()
    const flaky = {
      ...h.sentStore,
      recordDelivery: async () => { throw Object.assign(new Error('table down'), { statusCode: 503 }) },
    }
    const s = await h.run({ sentStore: flaky })
    assert.deepEqual([s.sent, s.failed, s.remaining], [1, 0, 0])
    assert.equal(h.calls.sent.length, 1)
    assert.equal([...h.table.rows.keys()].some((k) => k.startsWith('d-new|')), false)
    assert.ok(h.calls.logs.some((l) => /delivery record failed/.test(l[0]) && l[1] === 503))
  })

  test('logs mask subscriber addresses', async () => {
    const h = harness({ send: async (m) => { if (m.recipients.to[0].address === 'bob@example.com') throw new Error('x') } })
    await h.ready()
    await h.run()
    const dump = JSON.stringify(h.calls.logs)
    for (const x of SUBS) assert.ok(!dump.includes(x.email), x.email)
    assert.match(dump, /a\*\*\*@example\.com/)
  })
})

describe('runNotify: liveness, dry run and sweeps', () => {
  test('a post that is not live is skipped with no record, counts in remaining, and a later run sends it', async () => {
    let live = false
    const h = harness({ live: () => live })
    await h.ready()
    const first = await h.run()
    assert.deepEqual([first.posts, first.sent, first.remaining], [1, 0, 3])
    assert.equal(await h.sentStore.getPost('new'), null)
    assert.equal(h.calls.sent.length, 0)
    live = true
    const second = await h.run()
    assert.deepEqual([second.sent, second.remaining], [3, 0])
  })

  test('liveness is checked against the post URL and an isLive error means not live', async () => {
    const seen = []
    const h = harness({ live: (u) => { seen.push(u); throw new Error('network') } })
    await h.ready()
    const s = await h.run()
    assert.deepEqual(seen, ['https://moedim.dev/posts/new'])
    assert.deepEqual([s.sent, s.remaining], [0, 3])
  })

  test('dryRun has no side effects: nothing sent, written or swept', async () => {
    const h = harness()
    await h.ready()
    const before = h.table.ops.length
    const s = await h.run({ dryRun: true })
    assert.equal(h.calls.sent.length, 0)
    assert.equal(h.table.ops.length, before)
    assert.deepEqual([s.sent, s.remaining, s.posts], [0, 3, 1])
    assert.equal(h.calls.sweepPending + h.calls.sweepRate, 0)
    assert.equal(h.calls.sleeps.length, 0)
    assert.ok(h.calls.logs.some((l) => /would send to a\*\*\*@example\.com/.test(l[0])))
  })

  test('sweeps run once when nothing is pending', async () => {
    const h = harness({ posts: [OLD] })
    await h.ready()
    const s = await h.run()
    assert.deepEqual([s.posts, s.sent], [0, 0])
    assert.equal(h.calls.sweepPending, 1)
    assert.equal(h.calls.sweepRate, 1)
  })

  test('sweep failures are non-fatal and logged with a code only', async () => {
    const h = harness({ sweepFails: true })
    await h.ready()
    const s = await h.run()
    assert.equal(s.sent, 3)
    const failures = h.calls.logs.filter((l) => /cleanup .* failed/.test(l[0]))
    assert.equal(failures.length, 2)
    assert.ok(!JSON.stringify(failures).includes('secret detail'))
    assert.equal(failures[0][1], 503)
  })

  test('remaining counts confirmed subscribers still without a delivery row', async () => {
    const h = harness()
    await h.ready()
    await h.sentStore.recordDelivery('new', KEYS.a, false)
    const s = await h.run({ dryRun: true })
    assert.equal(s.remaining, 2)
    const live = await h.run()
    assert.deepEqual(recipients(h.calls).sort(), ['bob@example.com', 'carol@example.com'])
    assert.equal(live.sent, 2)
  })

  test('a not-live pending post still counts in remaining alongside a live one', async () => {
    const h = harness({
      posts: [OLD, NEW, { slug: 'newer', title: 'Newer', date: '2024/3/1' }],
      live: (u) => u.endsWith('/new'),
    })
    await h.ready()
    const s = await h.run()
    assert.deepEqual([s.posts, s.sent, s.remaining], [2, 3, 3])
  })

  test('posts are sent oldest first', async () => {
    const h = harness({
      posts: [OLD, { slug: 'second', title: 'Second', date: '2024/3/1' }, { slug: 'first', title: 'First', date: '2024/2/1' }],
      subs: [SUBS[0]],
    })
    await h.ready()
    await h.run()
    assert.deepEqual(h.calls.sent.map((m) => m.content.subject), ['New post: First', 'New post: Second'])
  })
})

describe('createSentStore', () => {
  test('hasAny, getPost, upsertPost and deliveries round-trip', async () => {
    const t = fakeTable()
    const st = notify.createSentStore({ table: t, now: () => T0 })
    assert.equal(await st.hasAny(), false)
    assert.equal(await st.getPost('p'), null)
    await st.upsertPost({ slug: 'p', title: 'P', done: false, recipients: 2 })
    assert.equal(await st.hasAny(), true)
    assert.deepEqual(await st.getPost('p'), { slug: 'p', title: 'P', done: false, recipients: 2 })
    assert.equal(await st.hasDelivery('p', 'k'), false)
    await st.recordDelivery('p', 'k')
    assert.equal(await st.hasDelivery('p', 'k'), true)
    assert.equal(t.rows.get('d-p|k').failed, false)
  })
  test('non-404 table errors propagate', async () => {
    const t = fakeTable()
    t.getEntity = async () => { throw Object.assign(new Error('x'), { statusCode: 500 }) }
    const st = notify.createSentStore({ table: t, now: () => T0 })
    await assert.rejects(st.getPost('p'), { statusCode: 500 })
    await assert.rejects(st.hasDelivery('p', 'k'), { statusCode: 500 })
  })
})

// ---------------------------------------------------------------- CLI
describe('notify-subscribers CLI', () => {
  const SCRIPT = path.join(ROOT, 'api/scripts/notify-subscribers.mjs')
  const FIVE = ['ACS_CONNECTION_STRING', 'STORAGE_CONNECTION_STRING', 'MAIL_FROM', 'UNSUB_SECRET_KEY', 'SITE_URL']
  const cleanEnv = (extra = {}) => {
    const env = { ...process.env }
    for (const n of FIVE) delete env[n]
    return { ...env, ...extra }
  }
  const run = (script, args, env) =>
    spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8', timeout: 20000 })
  let scratch
  before(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'notify-cli-'))
    // A copy without node_modules or posts: the CLI fails on its own (offline) after reading the environment.
    fs.cpSync(path.join(ROOT, 'api/src'), path.join(scratch, 'api/src'), { recursive: true })
    fs.cpSync(path.join(ROOT, 'api/scripts'), path.join(scratch, 'api/scripts'), { recursive: true })
    fs.writeFileSync(path.join(scratch, 'api/package.json'), '{"type":"module"}')
  })
  after(() => fs.rmSync(scratch, { recursive: true, force: true }))

  test('--help exits 0 and prints usage', () => {
    const r = run(SCRIPT, ['--help'], cleanEnv())
    assert.equal(r.status, 0)
    assert.match(r.stdout, /^Usage: node api\/scripts\/notify-subscribers\.mjs/)
    assert.equal(r.stderr, '')
  })

  test('--max out of range, non-numeric, missing, and unknown flags exit 2 with usage', () => {
    for (const args of [['--max', '11'], ['--max', '0'], ['--max=11'], ['--max', 'abc'], ['--max'], ['--bogus'], ['extra']]) {
      const r = run(SCRIPT, args, cleanEnv())
      assert.equal(r.status, 2, args.join(' '))
      assert.match(r.stderr, /^Usage:/, args.join(' '))
    }
  })

  test('--max within range is accepted (reaches the environment check)', () => {
    for (const args of [['--max', '10'], ['--max=1'], ['--dry-run', '--max', '3']]) {
      const r = run(SCRIPT, args, cleanEnv())
      assert.equal(r.status, 2, args.join(' '))
      assert.match(r.stderr, /^notify: missing env: /)
    }
  })

  test('missing environment exits 2 naming the variables (not SITE_URL)', () => {
    const r = run(SCRIPT, [], cleanEnv())
    assert.equal(r.status, 2)
    assert.match(r.stderr, /^notify: missing env: ACS_CONNECTION_STRING, STORAGE_CONNECTION_STRING, MAIL_FROM, UNSUB_SECRET_KEY\n/)
    const partial = run(SCRIPT, [], cleanEnv({ ACS_CONNECTION_STRING: 'x', MAIL_FROM: 'a@b.co' }))
    assert.equal(partial.status, 2)
    assert.match(partial.stderr, /^notify: missing env: STORAGE_CONNECTION_STRING, UNSUB_SECRET_KEY\n/)
  })

  test('an unexpected error prints one line with a code or name only and exits 1', () => {
    const secret = 'SECRETKEYVALUE123'
    const env = cleanEnv({
      ACS_CONNECTION_STRING: secret,
      STORAGE_CONNECTION_STRING: 'UseDevelopmentStorage=true;' + secret,
      MAIL_FROM: 'a@b.co',
      UNSUB_SECRET_KEY: secret,
    })
    const r = run(path.join(scratch, 'api/scripts/notify-subscribers.mjs'), ['--dry-run'], env)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /^notify: error: [A-Za-z_]+\n$/)
    assert.ok(!(r.stdout + r.stderr).includes('SECRETKEYVALUE'))
    assert.doesNotMatch(r.stderr, /Cannot find|node_modules|\//)
  })

  test('source: the error line prints only code or name and no log line references a connection string', () => {
    const src = read('api/scripts/notify-subscribers.mjs')
    assert.match(src, /process\.stderr\.write\(`notify: error: \$\{err\?\.code \?\? err\?\.name \?\? 'Error'\}\\n`\)/)
    assert.doesNotMatch(src, /err\??\.message|err\.stack|String\(err\)/)
    const out = src.split('\n').filter((l) => /console\.(log|error)|stderr\.write|stdout\.write|\blog\(/.test(l))
    for (const l of out) assert.doesNotMatch(l, /CONNECTION_STRING|UNSUB_SECRET_KEY|env\./, l)
    assert.match(src, /retryOptions: \{ maxRetries: 0 \}/)
  })
})
