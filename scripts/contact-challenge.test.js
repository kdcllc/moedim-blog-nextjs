'use strict'
// Tests for the contact math challenge: the signing library (api/src/lib/challenge.mjs), the contract additions
// (api/src/shared/contract.mjs), the rate limiter's read-only peek, handleChallenge / handleContact (every rejection path,
// JSON and form-encoded), the index.mjs wiring (source assertions) and the ContactForm no-JS server render.
// All fakes: in-memory table, fake mailer, injected clock and randomInt. Read-only for the repo; no network.
// CONTACT_TEST_ROOT points at an alternate repo copy (mutation checks).
// Run: node --test scripts/contact-challenge.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.CONTACT_TEST_ROOT ? path.resolve(process.env.CONTACT_TEST_ROOT) : REAL_ROOT
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')

let challenge, contract, handlers, ratelimit, tokens
before(async () => {
  challenge = await imp('api/src/lib/challenge.mjs')
  contract = await imp('api/src/shared/contract.mjs')
  handlers = await imp('api/src/lib/handlers.mjs')
  ratelimit = await imp('api/src/lib/ratelimit.mjs')
  tokens = await imp('api/src/lib/tokens.mjs')
})

// ---------------------------------------------------------------- fakes
const W = 3600000
const T0 = Date.UTC(2026, 0, 1, 12, 30)
const SECRET = 'unsub-key'
const notFound = () => Object.assign(new Error('not found'), { statusCode: 404 })

function fakeTable({ failGet } = {}) {
  const rows = new Map()
  const k = (pk, rk) => `${pk}|${rk}`
  const t = {
    rows,
    ops: [],
    async getEntity(pk, rk) {
      if (failGet) throw failGet
      const e = rows.get(k(pk, rk))
      if (!e) throw notFound()
      return { ...e }
    },
    async upsertEntity(e, mode) {
      t.ops.push(['upsert', e.partitionKey, e.rowKey, mode])
      rows.set(k(e.partitionKey, e.rowKey), { ...e })
    },
    async deleteEntity(pk, rk) {
      t.ops.push(['delete', pk, rk])
      if (!rows.delete(k(pk, rk))) throw notFound()
    },
    async *listEntities() {
      for (const e of [...rows.values()]) yield { ...e }
    },
  }
  return t
}

// Wraps a limiter so every call is recorded as [method, key].
function spy(limiter, calls) {
  return {
    check: async (key) => (calls.push(['check', key]), limiter.check(key)),
    peek: async (key) => (calls.push(['peek', key]), limiter.peek(key)),
  }
}

function setup() {
  const clock = { t: T0 }
  const now = () => clock.t
  const sent = []
  const logs = []
  const log = (...a) => logs.push(a)
  const mailer = { async send(msg) { sent.push(msg) } }
  const rlTable = fakeTable()
  const contactCalls = []
  const challengeCalls = []
  const contactLimiter = spy(ratelimit.createRateLimiter({ table: rlTable, now, limit: 5, windowMs: W, log }), contactCalls)
  const challengeLimiter = spy(ratelimit.createRateLimiter({ table: rlTable, now, limit: 30, windowMs: W, log }), challengeCalls)
  const config = { mailFrom: 'noreply@moedim.dev', contactTo: 'owner@moedim.dev', siteUrl: 'https://moedim.dev', ipSalt: 'salt', unsubKey: SECRET }
  const deps = { mailer, contactLimiter, challengeLimiter, subscribeLimiter: contactLimiter, subscribers: {}, config, now, log }
  return { clock, now, sent, rlTable, contactCalls, challengeCalls, deps, config }
}

const JSON_HDR = { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '1.2.3.4' }
const FORM_HDR = { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '1.2.3.4' }
const postJson = (body) => ({ method: 'POST', headers: JSON_HDR, text: JSON.stringify(body) })
const postForm = (body) => ({ method: 'POST', headers: FORM_HDR, text: new URLSearchParams(body).toString() })
const base = { name: 'Ana', email: 'ana@example.com', topic: 'prayer', message: 'Please pray for my family this week.' }

// A challenge (3 + 3 = 6) issued `ageMs` before the injected clock; fresh nonce on every call.
const chal = (s, { answer = '6', ageMs = 5000 } = {}) => ({
  challengeAnswer: answer,
  challengeToken: challenge.createChallenge({ secret: SECRET, now: s.clock.t - ageMs, randomInt: () => 3 }).token,
})
// Replace one character of a token segment (keeps the token well-formed so it reaches the signature check).
const flip = (str, i) => str.slice(0, i) + (str[i] === 'A' ? 'B' : 'A') + str.slice(i + 1)
const tamper = (token, segment) => {
  const parts = token.split('.')
  parts[segment] = segment === 0 ? String(Number(parts[0]) - 1000) : flip(parts[segment], 3)
  return parts.join('.')
}

// ---------------------------------------------------------------- challenge.mjs
describe('createChallenge', () => {
  test('calls randomInt(1, 10) once per operand and builds the question from the results', () => {
    const calls = []
    const seq = [4, 7]
    const c = challenge.createChallenge({ secret: SECRET, now: T0, randomInt: (...a) => (calls.push(a), seq[calls.length - 1]) })
    assert.deepEqual(calls, [[1, 10], [1, 10]])
    assert.equal(c.question, '4 + 7')
  })

  test('operands span 1 (min) to 9 (maxExclusive - 1)', () => {
    assert.equal(challenge.createChallenge({ secret: SECRET, now: T0, randomInt: (min) => min }).question, '1 + 1')
    assert.equal(challenge.createChallenge({ secret: SECRET, now: T0, randomInt: (min, max) => max - 1 }).question, '9 + 9')
  })

  test('default randomInt yields single-digit operands 1..9 in "a + b" format', () => {
    for (let i = 0; i < 25; i++) {
      const m = /^([1-9]) \+ ([1-9])$/.exec(challenge.createChallenge({ secret: SECRET, now: T0 }).question)
      assert.ok(m, 'question matches a + b')
    }
  })

  test('token has three segments, starts with iat, and never carries the answer', () => {
    const c = challenge.createChallenge({ secret: SECRET, now: T0, randomInt: () => 5 }) // 5 + 5 = 10
    const parts = c.token.split('.')
    assert.equal(parts.length, 3)
    assert.equal(parts[0], String(T0))
    assert.ok(!parts.includes('10'))
    assert.ok(!parts.includes('5'))
    assert.ok(parts[1].length >= 16 && parts[2].length === 43)
  })

  test('each call gets a fresh nonce', () => {
    const a = challenge.createChallenge({ secret: SECRET, now: T0, randomInt: () => 2 })
    const b = challenge.createChallenge({ secret: SECRET, now: T0, randomInt: () => 2 })
    assert.notEqual(a.token, b.token)
  })
})

describe('verifyChallenge', () => {
  const issue = (iat = T0, secret = SECRET) => challenge.createChallenge({ secret, now: iat, randomInt: () => 3 }).token // answer 6
  const v = (o) => challenge.verifyChallenge({ secret: SECRET, now: T0 + 5000, answer: '6', ...o })

  test('accepts the right answer (also with surrounding whitespace)', () => {
    const token = issue()
    assert.deepEqual(v({ token }), { ok: true })
    assert.deepEqual(v({ token, answer: ' 6 ' }), { ok: true })
  })

  test('rejects a wrong answer as wrong', () => {
    assert.deepEqual(v({ token: issue(), answer: '7' }), { ok: false, reason: 'wrong' })
  })

  test('rejects non-numeric, empty and non-string answers as wrong', () => {
    const token = issue()
    for (const answer of ['abc', '', '1234', '6.0', undefined, null, 6, {}]) {
      assert.deepEqual(v({ token, answer }), { ok: false, reason: 'wrong' }, `answer ${JSON.stringify(answer)}`)
    }
  })

  test('rejects a tampered iat, nonce or signature', () => {
    const token = issue()
    for (const seg of [0, 1, 2]) {
      assert.deepEqual(v({ token: tamper(token, seg) }), { ok: false, reason: 'wrong' }, `segment ${seg}`)
    }
  })

  test('rejects a token signed with a different secret', () => {
    assert.deepEqual(v({ token: issue(T0, 'other-secret') }), { ok: false, reason: 'wrong' })
  })

  test('too_fast at exactly minFillMs - 1, ok at exactly minFillMs', () => {
    const token = issue()
    assert.equal(contract.CHALLENGE.minFillMs, 3000)
    assert.deepEqual(v({ token, now: T0 + 2999 }), { ok: false, reason: 'too_fast' })
    assert.deepEqual(v({ token, now: T0 + 3000 }), { ok: true })
  })

  test('ok at exactly ttlMs, expired at ttlMs + 1', () => {
    const token = issue()
    assert.equal(contract.CHALLENGE.ttlMs, 600000)
    assert.deepEqual(v({ token, now: T0 + 600000 }), { ok: true })
    assert.deepEqual(v({ token, now: T0 + 600001 }), { ok: false, reason: 'expired' })
  })

  test('an iat more than 60 s in the future is invalid; within 60 s it is merely too_fast', () => {
    assert.deepEqual(v({ token: issue(T0 + 60001), now: T0 }), { ok: false, reason: 'invalid' })
    assert.deepEqual(v({ token: issue(T0 + 60000), now: T0 }), { ok: false, reason: 'too_fast' })
  })

  test('non-string and malformed tokens are invalid', () => {
    for (const token of [undefined, null, 123, {}, [], '', 'abc', 'a.b.c', '1.2', `${issue()}.extra`, `x${issue()}`]) {
      assert.deepEqual(v({ token }), { ok: false, reason: 'invalid' }, `token ${JSON.stringify(token)}`)
    }
  })

  test('never throws on undefined, null, objects or very long strings', () => {
    const long = 'x'.repeat(100000)
    const inputs = [undefined, null, {}, [], 'str', 42, { token: long, answer: long }, { token: {}, answer: {}, secret: null, now: 'x' }, { token: issue(), answer: '6' }]
    for (const input of inputs) {
      let r
      assert.doesNotThrow(() => { r = challenge.verifyChallenge(input) })
      assert.equal(r.ok, false)
      assert.ok(['invalid', 'expired', 'too_fast', 'wrong'].includes(r.reason))
    }
  })
})

describe('challengeKey', () => {
  test('is deterministic, secret-dependent and domain-separated from the subscriber key and unsub secret', () => {
    const k = challenge.challengeKey(SECRET)
    assert.ok(Buffer.isBuffer(k) && k.length === 32)
    assert.deepEqual(challenge.challengeKey(SECRET), k)
    assert.notDeepEqual(challenge.challengeKey('other'), k)
    const hex = k.toString('hex')
    const b64 = k.toString('base64url')
    for (const other of [tokens.subscriberKey('', SECRET), tokens.subscriberKey('a@b.co', SECRET), tokens.unsubSecret('', SECRET), tokens.unsubSecret('abc', SECRET)]) {
      assert.notEqual(other, hex)
      assert.notEqual(other, b64)
    }
  })
})

// ---------------------------------------------------------------- contract.mjs
describe('contract additions', () => {
  test('ENDPOINTS.challenge and LIMITS.messageMaxLinks', () => {
    assert.equal(contract.ENDPOINTS.challenge, '/api/challenge')
    assert.equal(contract.LIMITS.messageMaxLinks, 2)
  })

  test('CHALLENGE values and frozenness', () => {
    assert.deepEqual({ ...contract.CHALLENGE }, { answerField: 'challengeAnswer', tokenField: 'challengeToken', ttlMs: 600000, minFillMs: 3000 })
    assert.ok(Object.isFrozen(contract.CHALLENGE))
    assert.ok(Object.isFrozen(contract.ENDPOINTS))
    assert.ok(Object.isFrozen(contract.LIMITS))
    assert.throws(() => { contract.CHALLENGE.ttlMs = 1 }, TypeError)
  })

  test('countLinks counts http, https, www. and mixed case', () => {
    assert.equal(contract.countLinks('see http://a.com'), 1)
    assert.equal(contract.countLinks('see https://a.com'), 1)
    assert.equal(contract.countLinks('see www.a.com'), 1)
    assert.equal(contract.countLinks('HTTP://A.COM and Www.B.com and HtTpS://c.org'), 3)
    assert.equal(contract.countLinks('no links here'), 0)
  })

  test('countLinks returns 0 for non-strings', () => {
    for (const x of [undefined, null, 5, {}, ['http://a.com']]) assert.equal(contract.countLinks(x), 0)
  })

  test('countLinks does not double count https://www.', () => {
    assert.equal(contract.countLinks('https://www.a.com and https://www.b.com'), 2)
  })

  test('contract.mjs contains no regex lookbehind (Safari < 16.4 cannot parse it)', () => {
    const src = read('api/src/shared/contract.mjs')
    assert.ok(!src.includes('(?<='), 'no positive lookbehind')
    assert.ok(!src.includes('(?<!'), 'no negative lookbehind')
  })

  test('countLinks: www after https, mixed links, uppercase www', () => {
    assert.equal(contract.countLinks('https://www.a.com'), 1)
    assert.equal(contract.countLinks('http://a.com www.b.com'), 2)
    assert.equal(contract.countLinks('WWW.A.COM'), 1)
  })

  test('countLinks exact semantics: a slash directly before www. excludes it, but not before http(s)://', () => {
    assert.equal(contract.countLinks('//www.a.com'), 0)
    assert.equal(contract.countLinks('ftp://www.a.com'), 0)
    assert.equal(contract.countLinks('a/www.b.com'), 0)
    assert.equal(contract.countLinks('https:///www.a.com'), 1)
    assert.equal(contract.countLinks('//WWW.A.COM'), 0)
    assert.equal(contract.countLinks('x/https://a.com'), 1)
  })

  const msgWith = (n) => 'Hello there, please read ' + Array.from({ length: n }, (_, i) => `https://site${i}.com`).join(' ')
  const valid = (o) => contract.validateContact({ ...base, challengeAnswer: '7', ...o })

  test('validateContact allows exactly 2 links and rejects 3 with too_many_links', () => {
    assert.equal(valid({ message: msgWith(2) }).ok, true)
    const r = valid({ message: msgWith(3) })
    assert.equal(r.ok, false)
    assert.deepEqual(r.errors, { message: 'too_many_links' })
  })

  test('validateContact checks the challenge answer field', () => {
    assert.equal(valid({ challengeAnswer: '7' }).ok, true)
    assert.equal(valid({ challengeAnswer: ' 7 ' }).ok, true)
    assert.deepEqual(valid({ challengeAnswer: '' }).errors, { challengeAnswer: 'required' })
    assert.deepEqual(valid({ challengeAnswer: 'abc' }).errors, { challengeAnswer: 'invalid' })
    assert.deepEqual(valid({ challengeAnswer: '1234' }).errors, { challengeAnswer: 'invalid' })
    const missing = contract.validateContact({ ...base })
    assert.deepEqual(missing.errors, { challengeAnswer: 'required' })
  })

  test('validateContact value never carries the challenge fields', () => {
    const r = valid()
    assert.deepEqual(Object.keys(r.value).sort(), ['email', 'message', 'name', 'topic'])
  })
})

// ---------------------------------------------------------------- ratelimit peek
describe('createRateLimiter().peek', () => {
  const mk = (table, limit = 3) => ratelimit.createRateLimiter({ table, now: () => T0, limit, windowMs: W })

  test('true below the limit, false at it', async () => {
    const lim = mk(fakeTable())
    for (let i = 0; i < 3; i++) {
      assert.equal(await lim.peek('k'), true, `peek before check ${i}`)
      assert.equal(await lim.check('k'), true)
    }
    assert.equal(await lim.peek('k'), false)
    assert.equal(await lim.check('k'), false)
  })

  test('never writes', async () => {
    const t = fakeTable()
    const lim = mk(t)
    await lim.check('k')
    const before = t.ops.length
    await lim.peek('k')
    await lim.peek('missing')
    assert.equal(t.ops.length, before)
    assert.equal(t.rows.size, 1)
  })

  test('true on 404 (no row yet)', async () => {
    assert.equal(await mk(fakeTable()).peek('never-seen'), true)
  })

  test('fails open on table errors and logs the kind only', async () => {
    const logs = []
    const lim = ratelimit.createRateLimiter({ table: fakeTable({ failGet: Object.assign(new Error('boom'), { statusCode: 500 }) }), now: () => T0, limit: 1, windowMs: W, log: (...a) => logs.push(a) })
    assert.equal(await lim.peek('k'), true)
    assert.equal(logs.length, 1)
    assert.ok(!JSON.stringify(logs).includes('boom'))
  })
})

// ---------------------------------------------------------------- handleChallenge
describe('handleChallenge', () => {
  test('GET returns 200, no-store and a token that verifies with the computed answer', () => {
    const s = setup()
    const r = handlers.handleChallenge({ method: 'GET', headers: {}, text: '' }, s.deps)
    assert.equal(r.status, 200)
    assert.equal(r.headers['Cache-Control'], 'no-store')
    assert.equal(r.jsonBody.ok, true)
    const m = /^(\d) \+ (\d)$/.exec(r.jsonBody.question)
    assert.ok(m)
    const answer = String(Number(m[1]) + Number(m[2]))
    s.clock.t += 3000
    assert.deepEqual(challenge.verifyChallenge({ token: r.jsonBody.token, answer, secret: SECRET, now: s.clock.t }), { ok: true })
    assert.equal(challenge.verifyChallenge({ token: r.jsonBody.token, answer: String(Number(answer) + 1), secret: SECRET, now: s.clock.t }).ok, false)
    assert.ok(!r.jsonBody.token.split('.').includes(answer))
  })

  test('the token is stamped with the injected clock', () => {
    const s = setup()
    const r = handlers.handleChallenge({ method: 'GET', headers: {}, text: '' }, s.deps)
    assert.equal(r.jsonBody.token.split('.')[0], String(T0))
  })

  test('POST, PUT, DELETE and others are 405 without a token', () => {
    const s = setup()
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', undefined]) {
      const r = handlers.handleChallenge({ method, headers: {}, text: '' }, s.deps)
      assert.equal(r.status, 405, String(method))
      assert.deepEqual(r.jsonBody, { ok: false, error: 'invalid' })
    }
  })
})

// ---------------------------------------------------------------- handleContact
describe('handleContact challenge enforcement', () => {
  const CF = /^cf:/
  const cfChecks = (s) => s.challengeCalls.filter(([m, k]) => m === 'check' && CF.test(k))

  test('JSON: valid challenge sends the mail and answers 200', async () => {
    const s = setup()
    const r = await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)
    assert.equal(r.status, 200)
    assert.deepEqual(r.jsonBody, { ok: true })
    assert.equal(s.sent.length, 1)
    assert.match(s.sent[0].content.plainText, /Name: Ana\nEmail: ana@example\.com/)
  })

  test('form: valid challenge sends the mail and redirects 303 /contact/sent', async () => {
    const s = setup()
    const r = await handlers.handleContact(postForm({ ...base, ...chal(s) }), s.deps)
    assert.deepEqual([r.status, r.headers.Location], [303, '/contact/sent'])
    assert.equal(s.sent.length, 1)
  })

  const cases = {
    wrong: { make: (s) => chal(s, { answer: '7' }), code: 'wrong' },
    'missing token': { make: (s) => ({ challengeAnswer: '6' }), code: 'expired' },
    tampered: { make: (s) => { const c = chal(s); return { ...c, challengeToken: tamper(c.challengeToken, 1) } }, code: 'wrong' },
    expired: { make: (s) => chal(s, { ageMs: 600001 }), code: 'expired' },
    too_fast: { make: (s) => chal(s, { ageMs: 2999 }), code: 'too_fast' },
  }

  for (const [name, { make, code }] of Object.entries(cases)) {
    test(`JSON ${name}: 400 with fields.challengeAnswer=${code}, no send, no message-limiter check, one cf: failure recorded`, async () => {
      const s = setup()
      const r = await handlers.handleContact(postJson({ ...base, ...make(s) }), s.deps)
      assert.equal(r.status, 400)
      assert.deepEqual(r.jsonBody, { ok: false, error: 'invalid', fields: { challengeAnswer: code } })
      assert.equal(s.sent.length, 0)
      assert.deepEqual(s.contactCalls, [])
      assert.equal(cfChecks(s).length, 1)
      assert.equal(s.challengeCalls.filter(([m]) => m === 'check').length, 1)
    })

    test(`form ${name}: 303 /contact/error, no send, no message-limiter check, one cf: failure recorded`, async () => {
      const s = setup()
      const r = await handlers.handleContact(postForm({ ...base, ...make(s) }), s.deps)
      assert.deepEqual([r.status, r.headers.Location], [303, '/contact/error'])
      assert.equal(s.sent.length, 0)
      assert.deepEqual(s.contactCalls, [])
      assert.equal(cfChecks(s).length, 1)
      assert.equal(s.challengeCalls.filter(([m]) => m === 'check').length, 1)
    })
  }

  test('too many links: 400 too_many_links, no send, touches neither limiter (JSON and form)', async () => {
    const message = 'Look at https://a.com and https://b.com and https://c.com please'
    const s = setup()
    const r = await handlers.handleContact(postJson({ ...base, message, ...chal(s) }), s.deps)
    assert.equal(r.status, 400)
    assert.deepEqual(r.jsonBody, { ok: false, error: 'invalid', fields: { message: 'too_many_links' } })
    const f = await handlers.handleContact(postForm({ ...base, message, ...chal(s) }), s.deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/error'])
    assert.equal(s.sent.length, 0)
    assert.deepEqual(s.contactCalls, [])
    assert.deepEqual(s.challengeCalls, [])
  })

  test('the failure key is cf: plus the salted IP hash, shared across challenge failures', async () => {
    const s = setup()
    await handlers.handleContact(postJson({ ...base, ...chal(s, { answer: '1' }) }), s.deps)
    const expected = `cf:${tokens.hashIp('1.2.3.4', 'salt')}`
    assert.deepEqual(s.challengeCalls, [['peek', expected], ['check', expected]])
  })

  test('honeypot answers success before any challenge or limiter work (JSON and form)', async () => {
    const s = setup()
    const r = await handlers.handleContact(postJson({ ...base, website: 'http://spam.example' }), s.deps)
    assert.equal(r.status, 200)
    assert.deepEqual(r.jsonBody, { ok: true })
    const f = await handlers.handleContact(postForm({ ...base, website: 'x' }), s.deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/sent'])
    assert.equal(s.sent.length, 0)
    assert.deepEqual(s.challengeCalls, [])
    assert.deepEqual(s.contactCalls, [])
  })

  test('validation failures (missing answer, bad email) touch neither limiter', async () => {
    const s = setup()
    const r1 = await handlers.handleContact(postJson({ ...base }), s.deps)
    assert.deepEqual(r1.jsonBody, { ok: false, error: 'invalid', fields: { challengeAnswer: 'required' } })
    const r2 = await handlers.handleContact(postJson({ ...base, email: 'nope', ...chal(s) }), s.deps)
    assert.equal(r2.status, 400)
    assert.deepEqual(r2.jsonBody.fields, { email: 'invalid' })
    assert.deepEqual(s.contactCalls, [])
    assert.deepEqual(s.challengeCalls, [])
    assert.equal(s.rlTable.ops.length, 0)
  })

  test('rate limiting still applies to valid submissions: the 6th valid send is 429', async () => {
    const s = setup()
    for (let i = 0; i < 5; i++) {
      const r = await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)
      assert.equal(r.status, 200, `submission ${i + 1}`)
    }
    const r = await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)
    assert.equal(r.status, 429)
    assert.deepEqual(r.jsonBody, { ok: false, error: 'rate_limited' })
    assert.equal(s.sent.length, 5)
    const f = await handlers.handleContact(postForm({ ...base, ...chal(s) }), s.deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/error'])
  })

  test('correct answers never increment the cf: count', async () => {
    const s = setup()
    for (let i = 0; i < 3; i++) await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)
    assert.equal(s.sent.length, 3)
    assert.deepEqual(cfChecks(s), [])
    assert.deepEqual([...s.rlTable.rows.keys()].filter((k) => k.includes('cf:')), [])
  })

  test('30 wrong answers give 400; the 31st submission (correct answer) is 429 with no send', async () => {
    const s = setup()
    for (let i = 0; i < 30; i++) {
      const r = await handlers.handleContact(postJson({ ...base, ...chal(s, { answer: '7' }) }), s.deps)
      assert.equal(r.status, 400, `wrong answer ${i + 1}`)
    }
    const r = await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)
    assert.equal(r.status, 429)
    assert.deepEqual(r.jsonBody, { ok: false, error: 'rate_limited' })
    assert.equal(s.sent.length, 0)
    assert.deepEqual(s.contactCalls, [])
    const f = await handlers.handleContact(postForm({ ...base, ...chal(s) }), s.deps)
    assert.deepEqual([f.status, f.headers.Location], [303, '/contact/error'])
  })

  test('the next window resets the failure limit', async () => {
    const s = setup()
    for (let i = 0; i < 30; i++) await handlers.handleContact(postJson({ ...base, ...chal(s, { answer: '7' }) }), s.deps)
    assert.equal((await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)).status, 429)
    s.clock.t += W
    const r = await handlers.handleContact(postJson({ ...base, ...chal(s) }), s.deps)
    assert.equal(r.status, 200)
    assert.equal(s.sent.length, 1)
  })

  test('a different client IP has its own failure budget', async () => {
    const s = setup()
    for (let i = 0; i < 30; i++) await handlers.handleContact(postJson({ ...base, ...chal(s, { answer: '7' }) }), s.deps)
    const other = { method: 'POST', headers: { ...JSON_HDR, 'x-forwarded-for': '9.9.9.9' }, text: JSON.stringify({ ...base, ...chal(s) }) }
    assert.equal((await handlers.handleContact(other, s.deps)).status, 200)
  })
})

// ---------------------------------------------------------------- index.mjs wiring
describe('api/src/index.mjs wiring (source)', () => {
  const src = read('api/src/index.mjs')

  test('registers challenge for GET only', () => {
    assert.match(src, /register\('challenge', \['GET'\], handleChallenge\)/)
    assert.match(src, /handleChallenge/)
  })

  test('builds challengeLimiter with limit: 30', () => {
    assert.match(src, /challengeLimiter: createRateLimiter\(\{ \.\.\.base\.limiterOpts, limit: 30, log \}\)/)
  })
})

// ---------------------------------------------------------------- ContactForm SSR
const transpile = (rel) =>
  TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText

function load(rel) {
  const dir = path.posix.dirname(rel)
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime') return real(id)
    if (id.startsWith('.')) {
      const target = path.posix.normalize(path.posix.join(dir, id))
      if (target.endsWith('api/src/shared/contract.mjs')) return contract
    }
    throw new Error(`unexpected import ${id} from ${rel}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', transpile(rel))(req, m.exports, m)
  return m.exports
}

describe('ContactForm (server render, no JS)', () => {
  const REL = 'app/components/contact/ContactForm.tsx'
  let out
  before(() => {
    out = renderToStaticMarkup(React.createElement(load(REL).default))
  })
  const tag = (re) => re.exec(out)?.[0] ?? ''

  test('shows the noscript explanation', () => {
    assert.match(out, /<noscript>[^<]*Please enable JavaScript to send a message[^<]*math question[^<]*<\/noscript>/)
  })

  test('the challenge input carries the right attributes', () => {
    const input = tag(/<input[^>]*name="challengeAnswer"[^>]*>/)
    assert.ok(input, 'challenge input rendered')
    assert.match(input, /inputMode="numeric"|inputmode="numeric"/)
    assert.match(input, /autoComplete="off"|autocomplete="off"/)
    assert.match(input, /\brequired/)
    assert.match(input, /maxLength="3"|maxlength="3"/)
  })

  test('the hidden token input is present, named challengeToken and empty', () => {
    const input = tag(/<input[^>]*name="challengeToken"[^>]*>/)
    assert.ok(input)
    assert.match(input, /type="hidden"/)
    assert.match(input, /value=""/)
  })

  test('the submit button is disabled and the New question button is disabled before hydration', () => {
    assert.match(out, /<button[^>]*type="submit"[^>]*disabled=""|<button[^>]*disabled=""[^>]*type="submit"/)
    assert.match(out, /<button[^>]*type="button"[^>]*disabled=""[^>]*>New question<\/button>|<button[^>]*disabled=""[^>]*type="button"[^>]*>New question<\/button>/)
  })

  test('the form still posts natively to /api/contact and keeps the honeypot', () => {
    assert.match(out, /<form[^>]*action="\/api\/contact"/)
    assert.match(out, /<form[^>]*method="post"/)
    assert.match(out, /name="website"/)
  })

  test('source imports ENDPOINTS and CHALLENGE from the contract and hard-codes no /api/challenge', () => {
    const src = read(REL)
    const importLine = /import\s*\{([^}]*)\}\s*from\s*["'][^"']*shared\/contract\.mjs["']/.exec(src)
    assert.ok(importLine, 'imports from the shared contract')
    assert.match(importLine[1], /\bENDPOINTS\b/)
    assert.match(importLine[1], /\bCHALLENGE\b/)
    assert.ok(!/['"`]\/api\/challenge['"`]/.test(src), 'no /api/challenge string literal')
  })
})
