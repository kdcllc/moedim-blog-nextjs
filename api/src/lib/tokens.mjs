// Token and key helpers. Node built-ins only.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { normalizeEmail } from '../shared/contract.mjs'

/** 32 random bytes, base64url. */
export function newSecret() {
  return randomBytes(32).toString('base64url')
}

export function sha256Hex(s) {
  return createHash('sha256').update(String(s)).digest('hex')
}

/** Subscriber key: HMAC-SHA256(secretKey, 'sub:' + normalized email), hex. */
export function subscriberKey(email, secretKey) {
  return createHmac('sha256', String(secretKey)).update('sub:' + normalizeEmail(email)).digest('hex')
}

export function makeToken(key, secret) {
  return `${key}.${secret}`
}

/** Parse `<64 hex>.<base64url>`; anything else is null. */
export function parseToken(t) {
  if (typeof t !== 'string') return null
  const i = t.indexOf('.')
  if (i < 0) return null
  const key = t.slice(0, i)
  const secret = t.slice(i + 1)
  if (!/^[0-9a-f]{64}$/.test(key)) return null
  if (!/^[A-Za-z0-9_-]+$/.test(secret)) return null
  return { key, secret }
}

/** Timing-safe string comparison (hex or any equal-length-comparable strings). */
export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

export function hashIp(ip, salt) {
  return sha256Hex(String(salt) + '|' + String(ip))
}

/** Derived unsubscribe secret (never stored). */
export function unsubSecret(key, unsubKey) {
  return createHmac('sha256', String(unsubKey)).update('unsub:' + key).digest('base64url')
}

export function unsubToken(key, unsubKey) {
  return makeToken(key, unsubSecret(key, unsubKey))
}

/** The subscriber key when the token's secret matches, else null. */
export function verifyUnsubToken(token, unsubKey) {
  const p = parseToken(token)
  if (!p) return null
  return safeEqualHex(p.secret, unsubSecret(p.key, unsubKey)) ? p.key : null
}
