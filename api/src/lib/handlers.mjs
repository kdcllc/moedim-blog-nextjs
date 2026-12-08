// HTTP handlers with injected dependencies. SDK-free.
import {
  CHALLENGE,
  STATUS,
  isHoneypotFilled,
  validateContact,
  validateSubscribe,
} from '../shared/contract.mjs'
import { createChallenge, verifyChallenge } from './challenge.mjs'
import { clientIp, json, parseBody, redirect, wantsJson } from './http.mjs'
import { MailThrottledError, confirmMessage, contactMessage } from './mailer.mjs'
import {
  hashIp,
  makeToken,
  newSecret,
  parseToken,
  safeEqualHex,
  sha256Hex,
  subscriberKey,
  verifyUnsubToken,
} from './tokens.mjs'

const CONFIRM_TTL_MS = 7 * 24 * 3600 * 1000

const ok = (req, successPath) =>
  wantsJson(req.headers?.accept) ? json(200, { ok: true }) : redirect(successPath)

function fail(req, status, error, fields) {
  if (!wantsJson(req.headers?.accept)) return redirect(STATUS.error.path)
  const body = { ok: false, error }
  if (fields) body.fields = fields
  return json(status, body)
}

const body = (req) => parseBody({ contentType: req.headers?.['content-type'], text: req.text })

async function sendOrFail(req, deps, message, what) {
  try {
    await deps.mailer.send(message)
    return null
  } catch (err) {
    if (err instanceof MailThrottledError) return fail(req, 429, 'rate_limited')
    // Log the failure kind only: never the message, name or address.
    deps.log?.(`${what}: send failed`, err?.statusCode ?? err?.code ?? err?.name)
    return fail(req, 500, 'server')
  }
}

export function handleChallenge(req, deps) {
  if (req.method !== 'GET') return json(405, { ok: false, error: 'invalid' })
  const { question, token } = createChallenge({ secret: deps.config.unsubKey, now: deps.now() })
  const res = json(200, { ok: true, question, token })
  return { ...res, headers: { ...res.headers, 'Cache-Control': 'no-store' } }
}

export async function handleContact(req, deps) {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'invalid' })
  const input = body(req)
  if (isHoneypotFilled(input)) return ok(req, STATUS.sent.path)
  const v = validateContact(input)
  if (!v.ok) return fail(req, 400, 'invalid', v.errors)
  const ipKey = hashIp(clientIp(req.headers), deps.config.ipSalt)
  const failKey = `cf:${ipKey}`
  if (!(await deps.challengeLimiter.peek(failKey))) return fail(req, 429, 'rate_limited')
  const c = verifyChallenge({
    token: input[CHALLENGE.tokenField],
    answer: input[CHALLENGE.answerField],
    secret: deps.config.unsubKey,
    now: deps.now(),
  })
  if (!c.ok) {
    const code = c.reason === 'invalid' || c.reason === 'expired' ? 'expired' : c.reason
    if (!(await deps.challengeLimiter.check(failKey))) return fail(req, 429, 'rate_limited')
    return fail(req, 400, 'invalid', { [CHALLENGE.answerField]: code })
  }
  if (!(await deps.contactLimiter.check(`c:${ipKey}`))) return fail(req, 429, 'rate_limited')
  const failed = await sendOrFail(
    req,
    deps,
    contactMessage({ from: deps.config.mailFrom, to: deps.config.contactTo, input: v.value }),
    'contact',
  )
  return failed ?? ok(req, STATUS.sent.path)
}

export async function handleSubscribe(req, deps) {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'invalid' })
  const input = body(req)
  if (isHoneypotFilled(input)) return ok(req, STATUS.checkEmail.path)
  const ipKey = hashIp(clientIp(req.headers), deps.config.ipSalt)
  if (!(await deps.subscribeLimiter.check(`s:${ipKey}`))) return fail(req, 429, 'rate_limited')
  const v = validateSubscribe(input)
  if (!v.ok) return fail(req, 400, 'invalid', v.errors)

  const { email } = v.value
  const key = subscriberKey(email, deps.config.unsubKey)
  const existing = await deps.subscribers.get(key)
  if (existing?.status === 'confirmed') return ok(req, STATUS.checkEmail.path)

  const secret = newSecret()
  await deps.subscribers.upsertPending({
    key,
    email,
    confirmHash: sha256Hex(secret),
    confirmExpires: new Date(Number(deps.now()) + CONFIRM_TTL_MS).toISOString(),
  })
  const confirmUrl = `${deps.config.siteUrl}/api/confirm?token=${makeToken(key, secret)}`
  const failed = await sendOrFail(
    req,
    deps,
    confirmMessage({ from: deps.config.mailFrom, to: email, confirmUrl }),
    'subscribe',
  )
  return failed ?? ok(req, STATUS.checkEmail.path)
}

export async function handleConfirm(req, deps) {
  const invalid = redirect(STATUS.linkInvalid.path)
  if (req.method !== 'GET') return invalid
  const p = parseToken(req.query?.token)
  if (!p) return invalid
  const e = await deps.subscribers.get(p.key)
  if (!e || typeof e.confirmHash !== 'string' || !safeEqualHex(sha256Hex(p.secret), e.confirmHash)) {
    return invalid
  }
  if (e.status === 'confirmed') return redirect(STATUS.confirmed.path)
  if (!(Date.parse(e.confirmExpires) > Number(deps.now()))) return invalid
  if ((await deps.subscribers.confirm(p.key)) === false) return invalid
  return redirect(STATUS.confirmed.path)
}

export async function handleUnsubscribe(req, deps) {
  const isPost = req.method === 'POST'
  if (!isPost && req.method !== 'GET') return json(405, { ok: false, error: 'invalid' })
  const key = verifyUnsubToken(req.query?.token, deps.config.unsubKey)
  if (key) await deps.subscribers.remove(key)
  if (isPost) return json(200, { ok: true })
  return redirect(key ? STATUS.unsubscribed.path : STATUS.linkInvalid.path)
}
