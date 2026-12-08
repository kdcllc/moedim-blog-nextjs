'use strict'
// Tests for the shared contact/subscribe contract (api/src/shared/contract.mjs): constants, validateContact,
// validateSubscribe, normalizeEmail, isEmail, isHoneypotFilled, frozen exports and the no-imports rule.
// Read-only for the repo; no network. CONTACT_TEST_ROOT points at an alternate repo copy (mutation checks).
// Run: node --test scripts/contact-contract.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.CONTACT_TEST_ROOT ? path.resolve(process.env.CONTACT_TEST_ROOT) : REAL_ROOT
const FILE = path.join(ROOT, 'api/src/shared/contract.mjs')

let c
before(async () => {
  c = await import(pathToFileURL(FILE).href)
})

const good = { name: 'Ana', email: 'ana@example.com', topic: 'question', message: 'Hello there, friend.', challengeAnswer: '7' }
const a = (n) => 'a'.repeat(n)

describe('constants', () => {
  test('TOPICS lists the three topics in order', () => {
    assert.deepEqual(
      c.TOPICS.map((t) => [t.id, t.label]),
      [
        ['question', 'Question or feedback'],
        ['prayer', 'Prayer request'],
        ['speaking', 'Speaking or teaching invitation'],
      ],
    )
  })
  test('LIMITS values', () => {
    assert.deepEqual({ ...c.LIMITS }, { nameMax: 100, emailMax: 254, messageMin: 10, messageMax: 5000, messageMaxLinks: 2 })
  })
  test('ENDPOINTS values', () => {
    assert.deepEqual({ ...c.ENDPOINTS }, {
      contact: '/api/contact',
      subscribe: '/api/subscribe',
      confirm: '/api/confirm',
      unsubscribe: '/api/unsubscribe',
      challenge: '/api/challenge',
    })
  })
  test('HONEYPOT_FIELD is "website"', () => {
    assert.equal(c.HONEYPOT_FIELD, 'website')
  })
  test('STATUS has six pages with path, title and body', () => {
    assert.deepEqual(Object.keys(c.STATUS), ['sent', 'error', 'checkEmail', 'confirmed', 'unsubscribed', 'linkInvalid'])
    assert.deepEqual(Object.values(c.STATUS).map((s) => s.path), [
      '/contact/sent', '/contact/error', '/contact/check-email', '/contact/confirmed', '/contact/unsubscribed', '/contact/link-invalid',
    ])
    for (const s of Object.values(c.STATUS)) {
      assert.ok(s.title && s.body, s.path)
    }
    assert.equal(c.STATUS.linkInvalid.title, 'Link not valid')
  })
  test('exports are deeply frozen', () => {
    for (const o of [c.TOPICS, c.LIMITS, c.ENDPOINTS, c.STATUS, ...c.TOPICS, ...Object.values(c.STATUS)]) {
      assert.ok(Object.isFrozen(o))
    }
    assert.throws(() => {
      'use strict'
      c.LIMITS.nameMax = 1
    }, TypeError)
  })
  test('the contract has no import statements and no process access', () => {
    const src = fs.readFileSync(FILE, 'utf8')
    assert.doesNotMatch(src, /^\s*import\s/m)
    assert.doesNotMatch(src, /\brequire\(|\bimport\(|process\.env/)
  })
})

describe('normalizeEmail', () => {
  test('trims and lowercases', () => assert.equal(c.normalizeEmail('  Ana@Example.COM \n'), 'ana@example.com'))
  test('non-strings become empty', () => {
    for (const v of [undefined, null, 5, {}, []]) assert.equal(c.normalizeEmail(v), '')
  })
})

describe('isEmail', () => {
  const accept = ['a@b.co', 'ana.k+tag@mail.example.com', 'x@y.z.w']
  const reject = [
    '', 'plain', '@b.co', 'a@', 'a@b', 'a@@b.co', 'a@b@c.co', 'a b@c.co', 'a@b .co', 'a@.co', 'a@b.', ' a@b.co', 'a@b.co\n',
    null, undefined, 3, {},
  ]
  for (const s of accept) test(`accepts ${JSON.stringify(s)}`, () => assert.equal(c.isEmail(s), true))
  for (const s of reject) test(`rejects ${JSON.stringify(s)}`, () => assert.equal(c.isEmail(s), false))
  test('length boundary 254 accepted, 255 rejected', () => {
    const at = (n) => a(n - '@b.co'.length) + '@b.co'
    assert.equal(at(254).length, 254)
    assert.equal(c.isEmail(at(254)), true)
    assert.equal(c.isEmail(at(255)), false)
  })
})

describe('validateContact', () => {
  test('happy path returns trimmed, normalized value', () => {
    const r = c.validateContact({ ...good, name: '  Ana  ', email: ' ANA@Example.com ', message: '  Hello there, friend.  ' })
    assert.deepEqual(r, { ok: true, value: { name: 'Ana', email: 'ana@example.com', topic: 'question', message: 'Hello there, friend.' } })
  })
  test('every topic id is accepted', () => {
    for (const t of c.TOPICS) assert.equal(c.validateContact({ ...good, topic: t.id }).ok, true)
  })
  test('non-object input gives form: invalid', () => {
    for (const v of [null, undefined, 'x', 5, [], [good]]) {
      assert.deepEqual(c.validateContact(v), { ok: false, errors: { form: 'invalid' } })
    }
  })
  test('empty object reports every field', () => {
    assert.deepEqual(c.validateContact({}), {
      ok: false,
      errors: { name: 'required', email: 'required', topic: 'invalid', message: 'too_short', challengeAnswer: 'required' },
    })
  })
  test('name: whitespace-only is required; max boundary', () => {
    assert.equal(c.validateContact({ ...good, name: '   ' }).errors.name, 'required')
    assert.equal(c.validateContact({ ...good, name: a(100) }).ok, true)
    assert.equal(c.validateContact({ ...good, name: a(101) }).errors.name, 'too_long')
    assert.equal(c.validateContact({ ...good, name: 5 }).errors.name, 'required')
  })
  test('email: required, invalid and too_long', () => {
    assert.equal(c.validateContact({ ...good, email: '  ' }).errors.email, 'required')
    assert.equal(c.validateContact({ ...good, email: 'nope' }).errors.email, 'invalid')
    assert.equal(c.validateContact({ ...good, email: a(250) + '@b.co' }).errors.email, 'too_long')
    assert.equal(c.validateContact({ ...good, email: a(247) + '@b.co' }).ok, true)
  })
  test('topic: unknown, empty and non-string are invalid', () => {
    for (const t of ['other', '', undefined, 3]) assert.equal(c.validateContact({ ...good, topic: t }).errors.topic, 'invalid')
  })
  test('message boundaries: min-1, min, max, max+1', () => {
    assert.equal(c.validateContact({ ...good, message: a(9) }).errors.message, 'too_short')
    assert.equal(c.validateContact({ ...good, message: a(10) }).ok, true)
    assert.equal(c.validateContact({ ...good, message: a(5000) }).ok, true)
    assert.equal(c.validateContact({ ...good, message: a(5001) }).errors.message, 'too_long')
  })
  test('message: whitespace-only is too_short and padding does not count', () => {
    assert.equal(c.validateContact({ ...good, message: ' '.repeat(50) }).errors.message, 'too_short')
    assert.equal(c.validateContact({ ...good, message: '  ' + a(9) + '  ' }).errors.message, 'too_short')
    assert.equal(c.validateContact({ ...good, message: 42 }).errors.message, 'too_short')
  })
  test('only the failing fields are reported', () => {
    assert.deepEqual(c.validateContact({ ...good, email: 'x' }).errors, { email: 'invalid' })
  })
})

describe('validateSubscribe', () => {
  test('happy path normalizes', () => {
    assert.deepEqual(c.validateSubscribe({ email: ' Ana@Example.com ' }), { ok: true, value: { email: 'ana@example.com' } })
  })
  test('non-object gives form: invalid', () => {
    for (const v of [null, undefined, 'a@b.co', []]) assert.deepEqual(c.validateSubscribe(v), { ok: false, errors: { form: 'invalid' } })
  })
  test('required, invalid and too_long', () => {
    assert.deepEqual(c.validateSubscribe({}).errors, { email: 'required' })
    assert.deepEqual(c.validateSubscribe({ email: '   ' }).errors, { email: 'required' })
    assert.deepEqual(c.validateSubscribe({ email: 'bad' }).errors, { email: 'invalid' })
    assert.deepEqual(c.validateSubscribe({ email: a(250) + '@b.co' }).errors, { email: 'too_long' })
  })
})

describe('isHoneypotFilled', () => {
  test('true for a non-blank string', () => assert.equal(c.isHoneypotFilled({ website: 'http://spam' }), true))
  test('false for missing, empty or whitespace', () => {
    for (const v of [{}, { website: '' }, { website: '   ' }, { website: 5 }, { website: null }, { Website: 'x' }]) {
      assert.equal(c.isHoneypotFilled(v), false)
    }
  })
  test('false for non-objects', () => {
    for (const v of [null, undefined, 'website', [], 7]) assert.equal(c.isHoneypotFilled(v), false)
  })
})
