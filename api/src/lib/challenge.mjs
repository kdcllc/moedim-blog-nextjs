// Stateless math challenge: HMAC-signed token, no storage. Node built-ins only.
import { createHmac, randomBytes, randomInt as cryptoRandomInt, timingSafeEqual } from 'node:crypto'
import { CHALLENGE } from '../shared/contract.mjs'

const TOKEN_RE = /^\d{1,15}\.[A-Za-z0-9_-]{16,64}\.[A-Za-z0-9_-]{43}$/
const ANSWER_RE = /^\d{1,3}$/
const CLOCK_SKEW_MS = 60000

/** Challenge signing key, domain-separated from the 'sub:' and 'unsub:' uses of the secret. */
export function challengeKey(secret) {
  return createHmac('sha256', String(secret)).update('challenge-key:v1').digest()
}

function sign(secret, iat, nonce, sum) {
  return createHmac('sha256', challengeKey(secret)).update(`${iat}.${nonce}.${sum}`).digest('base64url')
}

/** New challenge `{ question, token }`; the answer is only an HMAC input, never in the token. */
export function createChallenge({ secret, now, randomInt = cryptoRandomInt }) {
  const a = randomInt(1, 10)
  const b = randomInt(1, 10)
  const iat = String(now)
  const nonce = randomBytes(16).toString('base64url')
  return { question: `${a} + ${b}`, token: `${iat}.${nonce}.${sign(secret, iat, nonce, a + b)}` }
}

/** `{ ok: true }` or `{ ok: false, reason: 'invalid' | 'expired' | 'too_fast' | 'wrong' }`. Never throws. */
export function verifyChallenge(input) {
  try {
    const { token, answer, secret, now } = input
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { ok: false, reason: 'invalid' }
    const [iat, nonce, sig] = token.split('.')
    const age = now - Number(iat)
    if (!(Number(iat) <= now + CLOCK_SKEW_MS)) return { ok: false, reason: 'invalid' }
    if (age > CHALLENGE.ttlMs) return { ok: false, reason: 'expired' }
    if (age < CHALLENGE.minFillMs) return { ok: false, reason: 'too_fast' }
    const a = typeof answer === 'string' ? answer.trim() : ''
    if (!ANSWER_RE.test(a)) return { ok: false, reason: 'wrong' }
    const expected = Buffer.from(sign(secret, iat, nonce, Number(a)))
    const given = Buffer.from(sig)
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: 'wrong' }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'invalid' }
  }
}
