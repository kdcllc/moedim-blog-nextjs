// Azure Functions v4 entry: wires real clients to the SDK-free handlers.
import { app } from '@azure/functions'
import { EmailClient } from '@azure/communication-email'
import { TableClient } from '@azure/data-tables'
import { createRateLimiter, RATE_WINDOW_MS } from './lib/ratelimit.mjs'
import { createSubscriberStore } from './lib/subscribers.mjs'
import { createMailer } from './lib/mailer.mjs'
import { toReq, toResponse, json, redirect, wantsJson } from './lib/http.mjs'
import { STATUS } from './shared/contract.mjs'
import { handleChallenge, handleContact, handleSubscribe, handleConfirm, handleUnsubscribe } from './lib/handlers.mjs'

const REQUIRED = [
  'ACS_CONNECTION_STRING',
  'STORAGE_CONNECTION_STRING',
  'MAIL_FROM',
  'CONTACT_TO',
  'SITE_URL',
  'IP_HASH_SALT',
  'UNSUB_SECRET_KEY',
]

let cached
async function getDeps(log) {
  const missing = REQUIRED.filter((n) => !process.env[n])
  if (missing.length) {
    log(`missing app setting(s): ${missing.join(', ')}`)
    return null
  }
  if (!cached) {
    const env = process.env
    const table = async (name) => {
      const t = TableClient.fromConnectionString(env.STORAGE_CONNECTION_STRING, name)
      try {
        await t.createTable() // no-op when it already exists
      } catch (err) {
        log(`createTable ${name} failed`, err?.statusCode ?? err?.code ?? err?.name) // best effort
      }
      return t
    }
    const [subsTable, rlTable] = await Promise.all([table('subscribers'), table('ratelimits')])
    const now = () => Date.now()
    const limiterOpts = { table: rlTable, now, limit: 5, windowMs: RATE_WINDOW_MS }
    cached = {
      config: {
        mailFrom: env.MAIL_FROM,
        contactTo: env.CONTACT_TO,
        siteUrl: env.SITE_URL.replace(/\/+$/, ''),
        ipSalt: env.IP_HASH_SALT,
        unsubKey: env.UNSUB_SECRET_KEY,
      },
      client: new EmailClient(env.ACS_CONNECTION_STRING, { retryOptions: { maxRetries: 0 } }),
      subsTable,
      limiterOpts,
      now,
    }
  }
  return cached
}

function register(name, methods, lib) {
  app.http(name, {
    methods,
    authLevel: 'anonymous',
    route: name,
    handler: async (request, context) => {
      const log = (...a) => context.log(...a)
      const req = await toReq(request)
      if (req.tooLarge) {
        return toResponse(
          wantsJson(req.headers.accept) ? json(413, { ok: false, error: 'invalid' }) : redirect(STATUS.error.path),
        )
      }
      try {
        const base = await getDeps(log)
        if (!base) return toResponse(wantsJson(req.headers.accept) ? json(500, { ok: false, error: 'server' }) : redirect(STATUS.error.path))
        const deps = {
          mailer: createMailer({ client: base.client, log }),
          subscribers: createSubscriberStore({ table: base.subsTable, now: base.now }),
          contactLimiter: createRateLimiter({ ...base.limiterOpts, log }),
          subscribeLimiter: createRateLimiter({ ...base.limiterOpts, log }),
          challengeLimiter: createRateLimiter({ ...base.limiterOpts, limit: 30, log }),
          config: base.config,
          now: base.now,
          log,
        }
        return toResponse(await lib(req, deps))
      } catch (err) {
        log('handler failed', err?.statusCode ?? err?.code ?? err?.name)
        return toResponse(
          wantsJson(req.headers.accept) ? json(500, { ok: false, error: 'server' }) : redirect(STATUS.error.path),
        )
      }
    },
  })
}

register('challenge', ['GET'], handleChallenge)
register('contact', ['POST'], handleContact)
register('subscribe', ['POST'], handleSubscribe)
register('confirm', ['GET'], handleConfirm)
register('unsubscribe', ['GET', 'POST'], handleUnsubscribe)
