'use strict'
// Tests for the contact/newsletter Functions code (api/src/lib/*, api/src/index.mjs wiring): handlers, rate limiter,
// subscriber store, tokens, http adapters and the mailer, all against fake mail, an in-memory table and an injected clock.
// index.mjs imports @azure/* so it is covered by source assertions only. Read-only for the repo; no network.
// CONTACT_TEST_ROOT points at an alternate repo copy (mutation checks).
// Run: node --test scripts/contact-api.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.CONTACT_TEST_ROOT ? path.resolve(process.env.CONTACT_TEST_ROOT) : REAL_ROOT
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let handlers, ratelimit, subs, tokens, http, mailer, contract, challenge
before(async () => {
  handlers = await imp('api/src/lib/handlers.mjs')
  ratelimit = await imp('api/src/lib/ratelimit.mjs')
  subs = await imp('api/src/lib/subscribers.mjs')
  tokens = await imp('api/src/lib/tokens.mjs')
  http = await imp('api/src/lib/http.mjs')
  mailer = await imp('api/src/lib/mailer.mjs')
  contract = await imp('api/src/shared/contract.mjs')
  challenge = await imp('api/src/lib/challenge.mjs')
})

// ---------------------------------------------------------------- fakes
const W = 3600000
const T0 = Date.UTC(2026, 0, 1, 12, 30)
const num = (v) => Number(v?.value ?? v)
const notFound = () => Object.assign(new Error('not found'), { statusCode: 404 })

function fakeTable() {
  const rows = new Map()
  const k = (pk, rk) => `${pk}|${rk}`
  const t = {
    rows,
    ops: [],
    async getEntity(pk, rk) {
      const e = rows.get(k(pk, rk))
      if (!e) throw notFound()
      return { ...e }
    },
    async upsertEntity(e, mode) {
      t.ops.push(['upsert', e.partitionKey, e.rowKey, mode])
      rows.set(k(e.partitionKey, e.rowKey), { ...e })
    },
    async updateEntity(e, mode) {
      t.ops.push(['update', e.partitionKey, e.rowKey, mode])
      const old = rows.get(k(e.partitionKey, e.rowKey))
      if (!old) throw notFound()
      rows.set(k(e.partitionKey, e.rowKey), mode === 'Merge' ? { ...old, ...e } : { ...e })
    },
    async deleteEntity(pk, rk) {
      t.ops.push(['delete', pk, rk])
      if (!rows.delete(k(pk, rk))) throw notFound()
    },
    async *listEntities({ queryOptions } = {}) {
      const f = queryOptions?.filter ?? ''
      const pk = /PartitionKey eq '([^']+)'/.exec(f)?.[1]
      const st = /status eq '([^']+)'/.exec(f)?.[1]
      for (const e of [...rows.values()]) {
        if (pk && e.partitionKey !== pk) continue
        if (st && e.status !== st) continue
        yield { ...e }
      }
    },
  }
  return t
}

function setup({ mailFail, topLevel } = {}) {
  const clock = { t: T0 }
  const now = () => clock.t
  const sent = []
  const logs = []
  const log = (...a) => logs.push(a)
  const m = {
    async send(msg) {
      if (mailFail) throw mailFail
      sent.push(msg)
    },
  }
  const rlTable = fakeTable()
  const subTable = fakeTable()
  const lim = () => ratelimit.createRateLimiter({ table: rlTable, now, limit: 5, windowMs: W, log })
  const challengeLimiter = ratelimit.createRateLimiter({ table: rlTable, now, limit: 30, windowMs: W, log })
  const config = {
    mailFrom: 'noreply@moedim.dev',
    contactTo: 'owner@moedim.dev',
    siteUrl: 'https://moedim.dev',
    ipSalt: 'salt',
    unsubKey: 'unsub-key',
  }
  const store = subs.createSubscriberStore({ table: subTable, now })
  const deps = { mailer: m, subscribers: store, contactLimiter: lim(), subscribeLimiter: lim(), challengeLimiter, config, now, log, ...topLevel }
  return { clock, now, sent, logs, rlTable, subTable, store, deps, config }
}

const JSON_HDR = { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '1.2.3.4' }
const FORM_HDR = { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '1.2.3.4' }
const post = (headers, body) => ({ method: 'POST', headers, text: typeof body === 'string' ? body : JSON.stringify(body) })
const form = (o) => new URLSearchParams(o).toString()
// A valid challenge (3 + 3 = 6) issued 5 s before the injected clock; fresh nonce on every call.
const chal = (s, answer = '6') => ({
  challengeAnswer: answer,
  challengeToken: challenge.createChallenge({ secret: s.config.unsubKey, now: s.clock.t - 5000, randomInt: () => 3 }).token,
})
const msg = { name: 'Ana <b>', email: 'ana@example.com', topic: 'prayer', message: 'Please pray <script>alert(1)</script> & thanks' }

// ---------------------------------------------------------------- handleContact
describe('handleContact', () => {
  test('GET is 405', async () => {
    const s = setup()
    const r = await handlers.handleContact({ method: 'GET', headers: {}, text: '' }, s.deps)
    assert.equal(r.status, 405)
    assert.equal(s.sent.length, 0)
  })

  test('JSON success sends exactly one escaped message with replyTo', async () => {
    const s = setup()
    const r = await handlers.handleContact(post(JSON_HDR, { ...msg, ...chal(s) }), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [200, { ok: true }])
    assert.equal(s.sent.length, 1)
    const m = s.sent[0]
    assert.deepEqual(m.replyTo, [{ address: 'ana@example.com' }])
    assert.equal(m.senderAddress, 'noreply@moedim.dev')
    assert.deepEqual(m.recipients.to, [{ address: 'owner@moedim.dev' }])
    assert.match(m.content.subject, /Prayer request/)
    assert.match(m.content.subject, /Ana <b>/)
    assert.doesNotMatch(m.content.html, /<script>|<b>/)
    assert.match(m.content.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; thanks/)
    assert.match(m.content.html, /Ana &lt;b&gt;/)
  })

  test('form-encoded success is 303 /contact/sent', async () => {
    const s = setup()
    const r = await handlers.handleContact(post(FORM_HDR, form({ ...msg, ...chal(s) })), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/sent'])
    assert.equal(s.sent.length, 1)
  })

  test('form-encoded invalid is 303 /contact/error and sends nothing', async () => {
    const s = setup()
    const r = await handlers.handleContact(post(FORM_HDR, form({ ...msg, ...chal(s), email: 'bad' })), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/error'])
    assert.equal(s.sent.length, 0)
  })

  test('JSON invalid is 400 with per-field codes', async () => {
    const s = setup()
    const r = await handlers.handleContact(post(JSON_HDR, { ...msg, ...chal(s), email: 'bad', message: 'x' }), s.deps)
    assert.equal(r.status, 400)
    assert.deepEqual(r.jsonBody, { ok: false, error: 'invalid', fields: { email: 'invalid', message: 'too_short' } })
    assert.equal(s.sent.length, 0)
  })

  test('malformed JSON is 400', async () => {
    const s = setup()
    const r = await handlers.handleContact(post(JSON_HDR, '{not json'), s.deps)
    assert.equal(r.status, 400)
    assert.equal(r.jsonBody.error, 'invalid')
    assert.equal(s.sent.length, 0)
  })

  test('honeypot answers success but sends nothing and does not touch the limiter', async () => {
    const s = setup()
    const r = await handlers.handleContact(post(JSON_HDR, { ...msg, website: 'http://spam' }), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [200, { ok: true }])
    assert.equal(s.sent.length, 0)
    assert.equal(s.rlTable.ops.length, 0)
    const f = await handlers.handleContact(post(FORM_HDR, form({ ...msg, website: 'x' })), s.deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/sent'])
    assert.equal(s.sent.length, 0)
  })

  test('rate limit: 429 after the 5th request per IP per hour, free again next window, IPs independent', async () => {
    const s = setup()
    const go = (ip) => handlers.handleContact(post({ ...JSON_HDR, 'x-forwarded-for': ip }, { ...msg, ...chal(s) }), s.deps)
    for (let i = 0; i < 5; i++) assert.equal((await go('9.9.9.9')).status, 200, `request ${i + 1}`)
    assert.equal(s.sent.length, 5)
    const blocked = await go('9.9.9.9')
    assert.equal(blocked.status, 429)
    assert.deepEqual(blocked.jsonBody, { ok: false, error: 'rate_limited' })
    assert.equal(s.sent.length, 5)
    assert.equal((await go('8.8.8.8')).status, 200)
    s.clock.t += W
    assert.equal((await go('9.9.9.9')).status, 200)
  })

  test('rate limit on a form post redirects to the error page', async () => {
    const s = setup()
    for (let i = 0; i < 5; i++) await handlers.handleContact(post(FORM_HDR, form({ ...msg, ...chal(s) })), s.deps)
    const r = await handlers.handleContact(post(FORM_HDR, form({ ...msg, ...chal(s) })), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/error'])
  })

  test('MailThrottledError maps to 429 rate_limited', async () => {
    const s = setup({ mailFail: new mailer.MailThrottledError(new Error('x')) })
    const r = await handlers.handleContact(post(JSON_HDR, { ...msg, ...chal(s) }), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [429, { ok: false, error: 'rate_limited' }])
  })

  test('a failing mailer is 500 server and the log holds neither message text nor address', async () => {
    const boom = Object.assign(new Error('failed for ana@example.com: Please pray'), { statusCode: 503 })
    const s = setup({ mailFail: boom })
    const r = await handlers.handleContact(post(JSON_HDR, { ...msg, ...chal(s) }), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [500, { ok: false, error: 'server' }])
    assert.ok(s.logs.length >= 1)
    const dump = JSON.stringify(s.logs)
    assert.ok(!dump.includes('ana@example.com'))
    assert.ok(!dump.includes('Please pray'))
    assert.ok(!dump.includes('Ana'))
    assert.ok(s.logs.every((l) => l.every((x) => typeof x === 'string' || typeof x === 'number')))
  })
})

// ---------------------------------------------------------------- handleSubscribe / confirm / unsubscribe
const tokenFrom = (sent) => /api\/confirm\?token=([^\s"]+)/.exec(sent.content.plainText)[1]

describe('handleSubscribe', () => {
  const sub = { email: ' Reader@Example.com ' }

  test('stores a pending row without the raw secret and mails a confirm link on siteUrl', async () => {
    const s = setup()
    const r = await handlers.handleSubscribe(post(JSON_HDR, sub), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [200, { ok: true }])
    assert.equal(s.sent.length, 1)
    const m = s.sent[0]
    assert.deepEqual(m.recipients.to, [{ address: 'reader@example.com' }])
    const url = /https:\/\/moedim\.dev\/api\/confirm\?token=\S+/.exec(m.content.plainText)
    assert.ok(url, 'confirmation URL uses siteUrl and /api/confirm?token=')
    const token = tokenFrom(m)
    const { key, secret } = tokens.parseToken(token)
    const row = s.subTable.rows.get(`sub|${key}`)
    assert.equal(row.status, 'pending')
    assert.equal(row.email, 'reader@example.com')
    assert.equal(row.confirmHash, tokens.sha256Hex(secret))
    assert.ok(!JSON.stringify(row).includes(secret), 'no raw secret stored')
    assert.equal(row.confirmExpires, new Date(T0 + 7 * 24 * 3600 * 1000).toISOString())
    assert.equal(row.subscribedAt, new Date(T0).toISOString())
  })

  test('form post redirects to /contact/check-email', async () => {
    const s = setup()
    const r = await handlers.handleSubscribe(post(FORM_HDR, form(sub)), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/check-email'])
  })

  test('invalid email: 400 JSON with fields, 303 error for a form', async () => {
    const s = setup()
    const j = await handlers.handleSubscribe(post(JSON_HDR, { email: 'nope' }), s.deps)
    assert.deepEqual([j.status, j.jsonBody], [400, { ok: false, error: 'invalid', fields: { email: 'invalid' } }])
    const f = await handlers.handleSubscribe(post(FORM_HDR, form({ email: 'nope' })), s.deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/error'])
    assert.equal(s.sent.length, 0)
  })

  test('GET is 405', async () => {
    const s = setup()
    assert.equal((await handlers.handleSubscribe({ method: 'GET', headers: {}, text: '' }, s.deps)).status, 405)
  })

  test('honeypot: success, nothing stored or sent', async () => {
    const s = setup()
    const r = await handlers.handleSubscribe(post(JSON_HDR, { ...sub, website: 'spam' }), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [200, { ok: true }])
    const f = await handlers.handleSubscribe(post(FORM_HDR, form({ ...sub, website: 'spam' })), s.deps)
    assert.equal(f.headers.Location, '/contact/check-email')
    assert.equal(s.sent.length, 0)
    assert.equal(s.subTable.rows.size, 0)
  })

  test('send failure is 500 server; throttle is 429; form post of either is 303 /contact/error', async () => {
    const fail = setup({ mailFail: Object.assign(new Error('x'), { statusCode: 500 }) })
    const r = await handlers.handleSubscribe(post(JSON_HDR, sub), fail.deps)
    assert.deepEqual([r.status, r.jsonBody], [500, { ok: false, error: 'server' }])
    const f = await handlers.handleSubscribe(post(FORM_HDR, form(sub)), setup({ mailFail: new Error('x') }).deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/error'])

    const thr = new mailer.MailThrottledError(new Error('x'))
    const t = await handlers.handleSubscribe(post(JSON_HDR, sub), setup({ mailFail: thr }).deps)
    assert.deepEqual([t.status, t.jsonBody], [429, { ok: false, error: 'rate_limited' }])
    const tf = await handlers.handleSubscribe(post(FORM_HDR, form(sub)), setup({ mailFail: thr }).deps)
    assert.deepEqual([tf.status, tf.headers.Location], [303, '/contact/error'])
  })

  test('rate limit is 429 after 5 and independent of the contact counter (c:/s: prefixes)', async () => {
    const s = setup()
    for (let i = 0; i < 5; i++) assert.equal((await handlers.handleContact(post(JSON_HDR, { ...msg, ...chal(s) }), s.deps)).status, 200)
    assert.equal((await handlers.handleContact(post(JSON_HDR, { ...msg, ...chal(s) }), s.deps)).status, 429)
    for (let i = 0; i < 5; i++) assert.equal((await handlers.handleSubscribe(post(JSON_HDR, sub), s.deps)).status, 200, `sub ${i + 1}`)
    const r = await handlers.handleSubscribe(post(JSON_HDR, sub), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [429, { ok: false, error: 'rate_limited' }])
    const prefixes = [...s.rlTable.rows.values()].map((e) => e.rowKey.slice(0, 2)).sort()
    assert.deepEqual([...new Set(prefixes)], ['c:', 's:'])
  })

  test('re-subscribing a confirmed address sends nothing and returns the same success', async () => {
    const s = setup()
    await handlers.handleSubscribe(post(JSON_HDR, sub), s.deps)
    const key = tokens.parseToken(tokenFrom(s.sent[0])).key
    await s.store.confirm(key)
    const before = JSON.stringify([...s.subTable.rows.values()])
    const r = await handlers.handleSubscribe(post(JSON_HDR, sub), s.deps)
    assert.deepEqual([r.status, r.jsonBody], [200, { ok: true }])
    assert.equal(s.sent.length, 1)
    assert.equal(JSON.stringify([...s.subTable.rows.values()]), before)
  })
})

describe('handleConfirm', () => {
  async function pending() {
    const s = setup()
    await handlers.handleSubscribe(post(JSON_HDR, { email: 'reader@example.com' }), s.deps)
    return { s, token: tokenFrom(s.sent[0]) }
  }
  const get = (token) => ({ method: 'GET', headers: {}, query: { token } })

  test('valid token confirms: 303 /contact/confirmed and the row is confirmed', async () => {
    const { s, token } = await pending()
    const r = await handlers.handleConfirm(get(token), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/confirmed'])
    const row = s.subTable.rows.get(`sub|${tokens.parseToken(token).key}`)
    assert.equal(row.status, 'confirmed')
    assert.equal(row.email, 'reader@example.com')
    assert.ok(row.confirmedAt)
    assert.ok(s.subTable.ops.some((o) => o[0] === 'update' && o[3] === 'Merge'))
  })

  test('already-confirmed subscriber is 303 /contact/confirmed', async () => {
    const { s, token } = await pending()
    await handlers.handleConfirm(get(token), s.deps)
    const r = await handlers.handleConfirm(get(token), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/confirmed'])
  })

  test('tampered, expired, unknown, malformed and wrong-method requests are 303 /contact/link-invalid', async () => {
    const { s, token } = await pending()
    const { key, secret } = tokens.parseToken(token)
    const flip = secret.slice(0, -1) + (secret.endsWith('A') ? 'B' : 'A')
    const bad = [
      get(`${key}.${flip}`),
      get(`${'0'.repeat(64)}.${secret}`),
      get('garbage'),
      get(undefined),
      { method: 'POST', headers: {}, query: { token } },
    ]
    for (const req of bad) {
      const r = await handlers.handleConfirm(req, s.deps)
      assert.deepEqual([r.status, r.headers.Location], [303, '/contact/link-invalid'])
    }
    assert.equal(s.subTable.rows.get(`sub|${key}`).status, 'pending')
    s.clock.t += 7 * 24 * 3600 * 1000 + 1000
    const exp = await handlers.handleConfirm(get(token), s.deps)
    assert.equal(exp.headers.Location, '/contact/link-invalid')
    assert.equal(s.subTable.rows.get(`sub|${key}`).status, 'pending')
  })

  test('a row removed between get and confirm gives link-invalid and is not recreated', async () => {
    const { s, token } = await pending()
    const key = tokens.parseToken(token).key
    const racing = {
      ...s.store,
      get: async (k) => {
        const e = await s.store.get(k)
        await s.subTable.deleteEntity('sub', k)
        return e
      },
    }
    const r = await handlers.handleConfirm(get(token), { ...s.deps, subscribers: racing })
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/link-invalid'])
    assert.equal(s.subTable.rows.has(`sub|${key}`), false)
  })
})

describe('handleUnsubscribe', () => {
  async function confirmed() {
    const s = setup()
    await handlers.handleSubscribe(post(JSON_HDR, { email: 'reader@example.com' }), s.deps)
    const key = tokens.parseToken(tokenFrom(s.sent[0])).key
    await s.store.confirm(key)
    return { s, key, token: tokens.unsubToken(key, s.config.unsubKey) }
  }

  test('GET removes the entity and redirects to /contact/unsubscribed', async () => {
    const { s, key, token } = await confirmed()
    assert.ok(s.subTable.rows.has(`sub|${key}`))
    const r = await handlers.handleUnsubscribe({ method: 'GET', headers: {}, query: { token } }, s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/unsubscribed'])
    assert.equal(s.subTable.rows.has(`sub|${key}`), false)
  })

  test('RFC 8058 POST removes the entity and answers 200', async () => {
    const { s, key, token } = await confirmed()
    const r = await handlers.handleUnsubscribe({ method: 'POST', headers: {}, query: { token }, text: 'List-Unsubscribe=One-Click' }, s.deps)
    assert.equal(r.status, 200)
    assert.equal(s.subTable.rows.has(`sub|${key}`), false)
  })

  test('unknown or invalid tokens: POST 200 with nothing removed, GET 303 link-invalid', async () => {
    const { s, key } = await confirmed()
    const unknown = tokens.unsubToken('f'.repeat(64), s.config.unsubKey)
    const wrongKey = tokens.unsubToken(key, 'other-key')
    assert.equal((await handlers.handleUnsubscribe({ method: 'POST', headers: {}, query: { token: unknown } }, s.deps)).status, 200)
    assert.equal((await handlers.handleUnsubscribe({ method: 'POST', headers: {}, query: { token: 'x' } }, s.deps)).status, 200)
    const g = await handlers.handleUnsubscribe({ method: 'GET', headers: {}, query: { token: wrongKey } }, s.deps)
    assert.deepEqual([g.status, g.headers.Location], [303, '/contact/link-invalid'])
    assert.ok(s.subTable.rows.has(`sub|${key}`))
  })

  test('other methods are 405', async () => {
    const { s, token } = await confirmed()
    assert.equal((await handlers.handleUnsubscribe({ method: 'PUT', headers: {}, query: { token } }, s.deps)).status, 405)
  })

  test('verifyUnsubToken rejects a token made with another key', () => {
    const key = 'a'.repeat(64)
    assert.equal(tokens.verifyUnsubToken(tokens.unsubToken(key, 'k1'), 'k1'), key)
    assert.equal(tokens.verifyUnsubToken(tokens.unsubToken(key, 'k1'), 'k2'), null)
    assert.equal(tokens.verifyUnsubToken(undefined, 'k1'), null)
  })
})

// ---------------------------------------------------------------- rate limiter
describe('rate limiter', () => {
  test('RATE_WINDOW_MS is one hour', () => assert.equal(ratelimit.RATE_WINDOW_MS, 3600000))

  test('windowStart is stored as a Double number', async () => {
    const t = fakeTable()
    const lim = ratelimit.createRateLimiter({ table: t, now: () => T0, limit: 5, windowMs: W })
    assert.equal(await lim.check('c:x'), true)
    const e = [...t.rows.values()][0]
    assert.deepEqual(e.windowStart, { value: T0 - (T0 % W), type: 'Double' })
    assert.equal(typeof e.windowStart.value, 'number')
    assert.equal(e.count, 1)
    assert.equal(e.rowKey, `c:x-${T0 - (T0 % W)}`)
  })

  test('a check by any key deletes another key\'s entity that is two windows old', async () => {
    const t = fakeTable()
    const ws = T0 - (T0 % W)
    const seed = (rk, start) => t.upsertEntity({ partitionKey: 'rl', rowKey: rk, count: 1, windowStart: { value: start, type: 'Double' } })
    await seed('c:old-2w', ws - 2 * W)
    await seed('c:prev', ws - W)
    const lim = ratelimit.createRateLimiter({ table: t, now: () => T0, limit: 5, windowMs: W })
    await lim.check('s:other')
    assert.equal(t.rows.has('rl|c:old-2w'), false)
    assert.equal(t.rows.has('rl|c:prev'), true)
  })

  test('fails open and logs only a code or name on a table error', async () => {
    const logs = []
    const t = fakeTable()
    t.getEntity = async () => {
      throw Object.assign(new Error('secret ana@example.com detail'), { statusCode: 500 })
    }
    const lim = ratelimit.createRateLimiter({ table: t, now: () => T0, limit: 5, windowMs: W, log: (...a) => logs.push(a) })
    assert.equal(await lim.check('c:x'), true)
    assert.deepEqual(logs, [['ratelimit table error; failing open', 500]])
    t.getEntity = async () => {
      throw Object.assign(new Error('x'), { code: 'ETIMEDOUT' })
    }
    await lim.check('c:x')
    assert.equal(logs[1][1], 'ETIMEDOUT')
    t.getEntity = async () => {
      throw new TypeError('boom')
    }
    await lim.check('c:x')
    assert.equal(logs[2][1], 'TypeError')
    assert.ok(!JSON.stringify(logs).includes('ana@example.com'))
  })

  test('sweepRateLimits deletes entities older than the previous window and keeps current ones', async () => {
    const t = fakeTable()
    const ws = T0 - (T0 % W)
    const seed = (rk, start) => t.upsertEntity({ partitionKey: 'rl', rowKey: rk, count: 1, windowStart: { value: start, type: 'Double' } })
    await seed('cur', ws)
    await seed('prev', ws - W)
    await seed('old2', ws - 2 * W)
    await seed('old9', ws - 9 * W)
    const n = await ratelimit.sweepRateLimits({ table: t, now: () => T0, windowMs: W })
    assert.equal(n, 2)
    assert.deepEqual([...t.rows.keys()].sort(), ['rl|cur', 'rl|prev'])
    assert.equal(num(t.rows.get('rl|cur').windowStart), ws)
  })
})

// ---------------------------------------------------------------- subscriber store
describe('subscriber store', () => {
  const mk = () => {
    const t = fakeTable()
    const c = { t: T0 }
    return { t, c, store: subs.createSubscriberStore({ table: t, now: () => c.t }) }
  }

  test('upsertPending stores the pending shape; get returns it; unknown key is null', async () => {
    const { t, store } = mk()
    await store.upsertPending({ key: 'k1', email: 'a@b.co', confirmHash: 'h', confirmExpires: '2026-01-08T00:00:00.000Z' })
    assert.deepEqual(await store.get('k1'), {
      partitionKey: 'sub', rowKey: 'k1', email: 'a@b.co', status: 'pending', confirmHash: 'h',
      confirmExpires: '2026-01-08T00:00:00.000Z', subscribedAt: new Date(T0).toISOString(),
    })
    assert.equal(await store.get('missing'), null)
    assert.equal(t.rows.size, 1)
  })

  test('get rethrows non-404 errors', async () => {
    const { t, store } = mk()
    t.getEntity = async () => {
      throw Object.assign(new Error('x'), { statusCode: 500 })
    }
    await assert.rejects(store.get('k'), { statusCode: 500 })
  })

  test('confirm merges into the row and returns true; a missing row returns false and is not recreated', async () => {
    const { t, store } = mk()
    await store.upsertPending({ key: 'k1', email: 'a@b.co', confirmHash: 'h', confirmExpires: 'x' })
    assert.equal(await store.confirm('k1'), true)
    const e = await store.get('k1')
    assert.equal(e.status, 'confirmed')
    assert.equal(e.email, 'a@b.co')
    assert.equal(e.confirmedAt, new Date(T0).toISOString())
    assert.equal(await store.confirm('gone'), false)
    assert.equal(t.rows.has('sub|gone'), false)
    assert.ok(t.ops.some((o) => o[0] === 'update' && o[3] === 'Merge'))
  })

  test('confirm rethrows non-404 errors', async () => {
    const { t, store } = mk()
    t.updateEntity = async () => {
      throw Object.assign(new Error('x'), { statusCode: 500 })
    }
    await assert.rejects(store.confirm('k'), { statusCode: 500 })
  })

  test('remove deletes, tolerates a missing row and rethrows other errors', async () => {
    const { t, store } = mk()
    await store.upsertPending({ key: 'k1', email: 'a@b.co', confirmHash: 'h', confirmExpires: 'x' })
    await store.remove('k1')
    assert.equal(t.rows.size, 0)
    await store.remove('k1')
    t.deleteEntity = async () => {
      throw Object.assign(new Error('x'), { statusCode: 500 })
    }
    await assert.rejects(store.remove('k1'), { statusCode: 500 })
  })

  test('listConfirmed returns confirmed rows only and skips rows without an email', async () => {
    const { t, store } = mk()
    const put = (rowKey, o) => t.upsertEntity({ partitionKey: 'sub', rowKey, ...o })
    await put('c1', { email: 'one@b.co', status: 'confirmed' })
    await put('c2', { status: 'confirmed' })
    await put('c3', { email: '', status: 'confirmed' })
    await put('p1', { email: 'pend@b.co', status: 'pending' })
    assert.deepEqual(await store.listConfirmed(), [{ email: 'one@b.co', key: 'c1' }])
  })

  test('sweepExpiredPending deletes expired pending rows only', async () => {
    const { t, store } = mk()
    const put = (rowKey, o) => t.upsertEntity({ partitionKey: 'sub', rowKey, email: 'a@b.co', ...o })
    const past = new Date(T0 - 1000).toISOString()
    const future = new Date(T0 + 1000).toISOString()
    await put('expired', { status: 'pending', confirmExpires: past })
    await put('fresh', { status: 'pending', confirmExpires: future })
    await put('confirmed-old', { status: 'confirmed', confirmExpires: past })
    assert.equal(await store.sweepExpiredPending(), 1)
    assert.deepEqual([...t.rows.keys()].sort(), ['sub|confirmed-old', 'sub|fresh'])
  })
})

// ---------------------------------------------------------------- tokens
describe('tokens', () => {
  test('subscriberKey is a keyed HMAC: differs per secretKey, normalizes email, is not sha256(email)', () => {
    const k1 = tokens.subscriberKey('A@B.co ', 'one')
    assert.match(k1, /^[0-9a-f]{64}$/)
    assert.notEqual(k1, tokens.subscriberKey('a@b.co', 'two'))
    assert.equal(k1, tokens.subscriberKey('a@b.co', 'one'))
    assert.notEqual(k1, crypto.createHash('sha256').update('a@b.co').digest('hex'))
    assert.notEqual(k1, crypto.createHash('sha256').update('sub:a@b.co').digest('hex'))
  })
  test('parseToken accepts <64 hex>.<base64url> only', () => {
    const key = 'ab'.repeat(32)
    assert.deepEqual(tokens.parseToken(`${key}.abc_-9`), { key, secret: 'abc_-9' })
    for (const t of [`${key}`, `${key}.`, `${key}.a b`, `${'g'.repeat(64)}.abc`, `short.abc`, 5, null]) {
      assert.equal(tokens.parseToken(t), null, String(t))
    }
  })
  test('safeEqualHex', () => {
    assert.equal(tokens.safeEqualHex('ab', 'ab'), true)
    assert.equal(tokens.safeEqualHex('ab', 'ac'), false)
    assert.equal(tokens.safeEqualHex('ab', 'abc'), false)
    assert.equal(tokens.safeEqualHex('ab', 5), false)
  })
  test('newSecret is random base64url; hashIp depends on salt', () => {
    assert.match(tokens.newSecret(), /^[A-Za-z0-9_-]{43}$/)
    assert.notEqual(tokens.newSecret(), tokens.newSecret())
    assert.notEqual(tokens.hashIp('1.1.1.1', 'a'), tokens.hashIp('1.1.1.1', 'b'))
    assert.ok(!tokens.hashIp('1.1.1.1', 'a').includes('1.1.1.1'))
  })
})

// ---------------------------------------------------------------- http adapters
describe('http adapters', () => {
  const req = (over = {}) => ({
    method: 'POST',
    headers: new Map([['Content-Type', 'application/json'], ['X-Forwarded-For', '1.1.1.1']]),
    query: new URLSearchParams('token=abc.def&x=1'),
    text: async () => '{"a":1}',
    ...over,
  })

  test('toReq yields a plain query, lowercase header keys and the text', async () => {
    const r = await http.toReq(req())
    assert.deepEqual(r.query, { token: 'abc.def', x: '1' })
    assert.deepEqual(r.headers, { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1' })
    assert.equal(r.method, 'POST')
    assert.equal(r.text, '{"a":1}')
    assert.equal(Object.getPrototypeOf(r.query), Object.prototype)
  })

  test('toReq accepts a Headers object', async () => {
    const r = await http.toReq(req({ headers: new Headers({ Accept: 'application/json' }) }))
    assert.deepEqual(r.headers, { accept: 'application/json' })
  })

  test('toReq flags bodies over 64 KiB (bytes, not characters), keeping headers', async () => {
    assert.equal(http.MAX_BODY_BYTES, 65536)
    assert.equal((await http.toReq(req({ text: async () => 'a'.repeat(65536) }))).tooLarge, undefined)
    assert.deepEqual(await http.toReq(req({ text: async () => 'a'.repeat(65537) })), {
      tooLarge: true,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1' },
    })
    assert.equal((await http.toReq(req({ text: async () => 'é'.repeat(32769) }))).tooLarge, true)
    const form = new URLSearchParams({
      name: 'Имя', email: 'a@b.co', topic: 'question', website: '', message: 'Д'.repeat(5000),
    }).toString()
    assert.ok(form.length < 65536)
    assert.equal((await http.toReq(req({ text: async () => form }))).tooLarge, undefined)
  })

  test('toResponse maps a redirect to a Location header and a JSON body', () => {
    assert.deepEqual(http.toResponse(http.redirect('/contact/sent')), { status: 303, headers: { Location: '/contact/sent' } })
    assert.deepEqual(http.toResponse(http.json(400, { ok: false })), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { ok: false },
    })
    assert.deepEqual(http.toResponse({ status: 204 }), { status: 204 })
  })

  test('parseBody handles JSON, form-encoded, malformed and other content types', () => {
    assert.deepEqual(http.parseBody({ contentType: 'application/json; charset=utf-8', text: '{"a":1}' }), { a: 1 })
    assert.deepEqual(http.parseBody({ contentType: 'APPLICATION/X-WWW-FORM-URLENCODED', text: 'a=1&b=x%20y' }), { a: '1', b: 'x y' })
    assert.equal(http.parseBody({ contentType: 'application/json', text: '{bad' }), null)
    assert.equal(http.parseBody({ contentType: 'application/json', text: '[1]' }), null)
    assert.equal(http.parseBody({ contentType: 'application/json', text: 'null' }), null)
    assert.equal(http.parseBody({ contentType: 'text/plain', text: 'a=1' }), null)
    assert.equal(http.parseBody({ text: '{}' }), null)
  })

  test('wantsJson reads the Accept header', () => {
    assert.equal(http.wantsJson('text/html, Application/JSON'), true)
    assert.equal(http.wantsJson('text/html'), false)
    assert.equal(http.wantsJson(undefined), false)
  })

  test('clientIp prefers x-azure-clientip, then the first x-forwarded-for entry, then unknown', () => {
    assert.equal(http.clientIp({ 'x-azure-clientip': '5.5.5.5', 'x-forwarded-for': '1.1.1.1' }), '5.5.5.5')
    assert.equal(http.clientIp({ 'x-azure-clientip': '  ', 'x-forwarded-for': '1.1.1.1' }), '1.1.1.1')
    assert.equal(http.clientIp({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }), '1.1.1.1')
    assert.equal(http.clientIp({ 'x-forwarded-for': '1.2.3.4:5678' }), '1.2.3.4')
    assert.equal(http.clientIp({ 'x-forwarded-for': '[2001:db8::1]:443, 9.9.9.9' }), '2001:db8::1')
    assert.equal(http.clientIp({ 'x-forwarded-for': '[2001:db8::1]' }), '2001:db8::1')
    assert.equal(http.clientIp({ 'x-forwarded-for': '2001:db8::1' }), '2001:db8::1')
    assert.equal(http.clientIp({}), 'unknown')
    assert.equal(http.clientIp({ 'x-forwarded-for': ' , ' }), 'unknown')
    assert.equal(http.clientIp(undefined), 'unknown')
  })
})

// ---------------------------------------------------------------- mailer
describe('mailer', () => {
  const message = { content: { subject: 's' } }

  test('send calls beginSend once with { abortSignal, onResponse } and never polls', async () => {
    const calls = []
    let polled = 0
    const client = {
      beginSend: async (m, o) => {
        calls.push([m, o])
        return { pollUntilDone: async () => polled++ }
      },
    }
    await mailer.createMailer({ client }).send(message)
    assert.equal(calls.length, 1)
    assert.equal(calls[0][0], message)
    assert.ok(calls[0][1].abortSignal instanceof AbortSignal)
    assert.equal(typeof calls[0][1].onResponse, 'function')
    assert.equal(polled, 0)
  })

  test('resolves when onResponse reports a 2xx POST and beginSend then rejects because of the abort', async () => {
    let signal
    const client = {
      beginSend: async (_m, o) => {
        signal = o.abortSignal
        o.onResponse({ request: { method: 'POST' }, status: 202 })
        throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      },
    }
    await mailer.createMailer({ client }).send(message)
    assert.equal(signal.aborted, true)
  })

  test('a non-2xx or non-POST response does not count as accepted', async () => {
    for (const res of [{ request: { method: 'POST' }, status: 500 }, { request: { method: 'GET' }, status: 202 }]) {
      const client = {
        beginSend: async (_m, o) => {
          o.onResponse(res)
          throw Object.assign(new Error('x'), { statusCode: 500 })
        },
      }
      await assert.rejects(mailer.createMailer({ client }).send(message), { statusCode: 500 })
    }
  })

  test('{ statusCode: 429 } and { code: "TooManyRequests" } map to MailThrottledError and log without the cause', async () => {
    for (const err of [{ statusCode: 429 }, { code: 'TooManyRequests' }]) {
      const logs = []
      const client = { beginSend: async () => { throw err } }
      await assert.rejects(mailer.createMailer({ client, log: (...a) => logs.push(a) }).send(message), (e) => {
        assert.ok(e instanceof mailer.MailThrottledError)
        assert.equal(e.cause, err)
        return true
      })
      assert.equal(logs.length, 1)
    }
  })

  test('{ statusCode: 500 } is rethrown as the same object, not a MailThrottledError', async () => {
    const err = { statusCode: 500 }
    const client = { beginSend: async () => { throw err } }
    let caught
    try {
      await mailer.createMailer({ client }).send(message)
    } catch (e) {
      caught = e
    }
    assert.equal(caught, err)
    assert.ok(!(caught instanceof mailer.MailThrottledError))
  })

  test('newPostMessage carries title, description, post link, unsubscribe link and RFC 8058 headers', () => {
    const m = mailer.newPostMessage({
      from: 'f@x.co', to: 'r@x.co',
      post: { title: 'T <1>', description: 'D & E', url: 'https://moedim.dev/posts/p' },
      unsubscribeUrl: 'https://moedim.dev/api/unsubscribe?token=abc',
    })
    for (const part of [m.content.plainText, m.content.html]) {
      assert.match(part, /D (&|&amp;) E/)
      assert.match(part, /https:\/\/moedim\.dev\/posts\/p/)
      assert.match(part, /api\/unsubscribe\?token=abc/)
    }
    assert.match(m.content.plainText, /T <1>/)
    assert.match(m.content.html, /T &lt;1&gt;/)
    assert.deepEqual(m.headers, {
      'List-Unsubscribe': '<https://moedim.dev/api/unsubscribe?token=abc>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    })
    assert.deepEqual(m.recipients.to, [{ address: 'r@x.co' }])
  })

  test('contactMessage strips newlines from the subject (no header injection)', () => {
    const m = mailer.contactMessage({
      from: 'f@x.co', to: 'o@x.co',
      input: { name: 'A\r\nBcc: x@y.z', email: 'a@b.co', topic: 'question', message: 'm' },
    })
    assert.doesNotMatch(m.content.subject, /[\r\n]/)
  })
})

// ---------------------------------------------------------------- source assertions
describe('library and wiring source', () => {
  test('lib modules import no @azure packages', () => {
    const dir = path.join(ROOT, 'api/src/lib')
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs'))
    assert.ok(files.length >= 7)
    for (const f of files) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8')
      const specs = [...src.matchAll(/^\s*import[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1])
      for (const s of specs) assert.ok(!s.startsWith('@azure/'), `${f} imports ${s}`)
      assert.doesNotMatch(src, /import\(\s*['"]@azure/, f)
    }
  })

  const idx = () => read('api/src/index.mjs')

  test('index.mjs registers every route with its methods', () => {
    const src = idx()
    assert.match(src, /register\('challenge', \['GET'\], handleChallenge\)/)
    assert.match(src, /register\('contact', \['POST'\], handleContact\)/)
    assert.match(src, /register\('subscribe', \['POST'\], handleSubscribe\)/)
    assert.match(src, /register\('confirm', \['GET'\], handleConfirm\)/)
    assert.match(src, /register\('unsubscribe', \['GET', 'POST'\], handleUnsubscribe\)/)
    assert.match(src, /app\.http\(name, \{\s*methods,\s*authLevel: 'anonymous',\s*route: name,/)
    assert.equal((src.match(/^register\(/gm) || []).length, 5)
  })

  test('index.mjs disables SDK retries on the email client', () => {
    assert.match(idx(), /new EmailClient\([^)]*\{ retryOptions: \{ maxRetries: 0 \} \}\)/)
  })

  test('index.mjs falls back to JSON 500 or the error redirect from catch and from missing settings', () => {
    const src = idx()
    const fallback = "wantsJson(req.headers.accept) ? json(500, { ok: false, error: 'server' }) : redirect(STATUS.error.path)"
    const flat = src.replace(/\s+/g, ' ')
    const norm = fallback.replace(/\s+/g, ' ')
    assert.equal(flat.split(norm).length - 1, 2, 'both the missing-settings branch and the catch use the same choice')
    assert.match(src, /catch \(err\) \{\s*log\('handler failed', err\?\.statusCode \?\? err\?\.code \?\? err\?\.name\)/)
    assert.match(src, /if \(!base\) return toResponse\(/)
    assert.match(
      src,
      /if \(req\.tooLarge\) \{\s*return toResponse\(\s*wantsJson\(req\.headers\.accept\) \? json\(413, \{ ok: false, error: 'invalid' \}\) : redirect\(STATUS\.error\.path\),?\s*\)\s*\}/,
    )
  })

  test('index.mjs requires every app setting and shares one table-backed limiter config', () => {
    const src = idx()
    for (const n of ['ACS_CONNECTION_STRING', 'STORAGE_CONNECTION_STRING', 'MAIL_FROM', 'CONTACT_TO', 'SITE_URL', 'IP_HASH_SALT', 'UNSUB_SECRET_KEY']) {
      assert.match(src, new RegExp(`'${n}'`))
    }
    assert.match(src, /limit: 5, windowMs: RATE_WINDOW_MS/)
  })

  test('contract endpoints match the registered routes', () => {
    for (const [name, p] of Object.entries(contract.ENDPOINTS)) assert.equal(p, `/api/${name}`)
  })
})
