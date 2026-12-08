// Shared contact/subscribe contract: used by the browser forms, the Functions
// and the newsletter sender. Dependency-free; no imports, no environment access.

/**
 * @typedef {{ ok: true } | { ok: false, error: 'invalid' | 'rate_limited' | 'server', fields?: Record<string, string> }} ApiResponse
 */

/** Contact topics. */
export const TOPICS = Object.freeze([
  Object.freeze({ id: 'question', label: 'Question or feedback' }),
  Object.freeze({ id: 'prayer', label: 'Prayer request' }),
  Object.freeze({ id: 'speaking', label: 'Speaking or teaching invitation' }),
])

export const LIMITS = Object.freeze({ nameMax: 100, emailMax: 254, messageMin: 10, messageMax: 5000, messageMaxLinks: 2 })

/** Math-challenge field names and timings (the challenge itself is issued by /api/challenge). */
export const CHALLENGE = Object.freeze({ answerField: 'challengeAnswer', tokenField: 'challengeToken', ttlMs: 600000, minFillMs: 3000 })

/** Hidden spam-trap field name. */
export const HONEYPOT_FIELD = 'website'

export const ENDPOINTS = Object.freeze({
  contact: '/api/contact',
  subscribe: '/api/subscribe',
  confirm: '/api/confirm',
  unsubscribe: '/api/unsubscribe',
  challenge: '/api/challenge',
})

const status = (path, title, body) => Object.freeze({ path, title, body })

/** Status pages the API redirects to. */
export const STATUS = Object.freeze({
  sent: status('/contact/sent', 'Message sent', 'Thank you. Your message has been sent and we will reply as soon as we can.'),
  error: status('/contact/error', 'Something went wrong', 'We could not complete your request. Please try again in a little while.'),
  checkEmail: status('/contact/check-email', 'Check your email', 'We sent you a link. Open it to confirm your subscription.'),
  confirmed: status('/contact/confirmed', 'Subscription confirmed', 'Thank you. You are now subscribed to new posts.'),
  unsubscribed: status('/contact/unsubscribed', 'You are unsubscribed', 'You will no longer receive new post emails.'),
  linkInvalid: status('/contact/link-invalid', 'Link not valid', 'This link is invalid or has expired. Please request a new one.'),
})

/** Trim and lowercase an email; non-strings become ''. */
export function normalizeEmail(s) {
  return typeof s === 'string' ? s.trim().toLowerCase() : ''
}

/** True for a plausible email address (one @, dotted domain, no whitespace). */
export function isEmail(s) {
  if (typeof s !== 'string' || s.length === 0 || s.length > LIMITS.emailMax) return false
  if (/\s/.test(s)) return false
  const parts = s.split('@')
  if (parts.length !== 2) return false
  const [local, domain] = parts
  return local.length > 0 && domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.')
}

/** Number of http(s):// or www. links in a string; non-strings count 0. */
export function countLinks(text) {
  if (typeof text !== 'string') return 0
  // A www. directly after a slash is part of an earlier URL (or a path), so it is not a separate link.
  return [...text.matchAll(/\bhttps?:\/\/|\bwww\./gi)].filter((m) => !/^www/i.test(m[0]) || text[m.index - 1] !== '/').length
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function checkEmail(raw) {
  const email = normalizeEmail(raw)
  if (!email) return { error: 'required' }
  if (email.length > LIMITS.emailMax) return { error: 'too_long' }
  if (!isEmail(email)) return { error: 'invalid' }
  return { value: email }
}

/** Validate a contact submission. Never throws. */
export function validateContact(input) {
  if (!isPlainObject(input)) return { ok: false, errors: { form: 'invalid' } }
  const errors = {}

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name) errors.name = 'required'
  else if (name.length > LIMITS.nameMax) errors.name = 'too_long'

  const em = checkEmail(input.email)
  if (em.error) errors.email = em.error

  const topic = typeof input.topic === 'string' ? input.topic : ''
  if (!TOPICS.some((t) => t.id === topic)) errors.topic = 'invalid'

  const message = typeof input.message === 'string' ? input.message.trim() : ''
  if (message.length < LIMITS.messageMin) errors.message = 'too_short'
  else if (message.length > LIMITS.messageMax) errors.message = 'too_long'
  else if (countLinks(message) > LIMITS.messageMaxLinks) errors.message = 'too_many_links'

  const rawAnswer = input[CHALLENGE.answerField]
  const answer = typeof rawAnswer === 'string' ? rawAnswer.trim() : ''
  if (!answer) errors[CHALLENGE.answerField] = 'required'
  else if (!/^\d{1,3}$/.test(answer)) errors[CHALLENGE.answerField] = 'invalid'

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return { ok: true, value: { name, email: em.value, topic, message } }
}

/** Validate a newsletter subscription. Never throws. */
export function validateSubscribe(input) {
  if (!isPlainObject(input)) return { ok: false, errors: { form: 'invalid' } }
  const em = checkEmail(input.email)
  if (em.error) return { ok: false, errors: { email: em.error } }
  return { ok: true, value: { email: em.value } }
}

/** True when the honeypot field holds a non-blank string. */
export function isHoneypotFilled(input) {
  if (!isPlainObject(input)) return false
  const v = input[HONEYPOT_FIELD]
  return typeof v === 'string' && v.trim().length > 0
}
