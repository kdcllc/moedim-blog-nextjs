#!/usr/bin/env node
// Emails confirmed subscribers about posts not yet recorded as sent. Run after each production deploy.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { runNotify, createSentStore } from '../src/lib/notify.mjs'
import { createSubscriberStore } from '../src/lib/subscribers.mjs'
import { createMailer } from '../src/lib/mailer.mjs'
import { sweepRateLimits, RATE_WINDOW_MS } from '../src/lib/ratelimit.mjs'

const USAGE = `Usage: node api/scripts/notify-subscribers.mjs [--dry-run] [--max <1-10>] [--help]

Env: ACS_CONNECTION_STRING, STORAGE_CONNECTION_STRING, MAIL_FROM, UNSUB_SECRET_KEY, SITE_URL (default https://moedim.dev)
`

function parseArgs(argv) {
  const out = { dryRun: false, max: 6, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') out.dryRun = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a === '--max' || a.startsWith('--max=')) {
      const v = a === '--max' ? argv[++i] : a.slice(6)
      if (!/^\d+$/.test(String(v ?? '')) || +v < 1 || +v > 10) return null
      out.max = +v
    } else return null
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
if (!args) {
  process.stderr.write(USAGE)
  process.exitCode = 2
} else if (args.help) {
  process.stdout.write(USAGE)
} else {
  try {
    await main(args)
  } catch (err) {
    process.stderr.write(`notify: error: ${err?.code ?? err?.name ?? 'Error'}\n`)
    process.exitCode = 1
  }
}

async function main({ dryRun, max }) {
  const env = process.env
  const missing = ['ACS_CONNECTION_STRING', 'STORAGE_CONNECTION_STRING', 'MAIL_FROM', 'UNSUB_SECRET_KEY'].filter(
    (n) => !env[n],
  )
  if (missing.length) {
    process.stderr.write(`notify: missing env: ${missing.join(', ')}\n${USAGE}`)
    process.exitCode = 2
    return
  }
  const config = {
    mailFrom: env.MAIL_FROM,
    siteUrl: (env.SITE_URL || 'https://moedim.dev').replace(/\/+$/, ''),
    unsubKey: env.UNSUB_SECRET_KEY,
  }

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
  const matter = createRequire(import.meta.url)('gray-matter')
  const { isDraft } = await import(new URL('../../app/lib/posts/draft.mjs', import.meta.url).href)
  const dir = path.join(root, 'posts')
  const posts = readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ f, data: matter(readFileSync(path.join(dir, f), 'utf8')).data }))
    .filter(({ data }) => !isDraft(data))
    .map(({ f, data }) => {
      return { slug: f.slice(0, -3), title: String(data.title ?? f.slice(0, -3)), description: data.description ?? '', date: data.date }
    })

  const { TableClient } = await import('@azure/data-tables')
  const { EmailClient } = await import('@azure/communication-email')
  const table = async (name) => {
    const t = TableClient.fromConnectionString(env.STORAGE_CONNECTION_STRING, name)
    if (!dryRun) {
      try {
        await t.createTable()
      } catch {
        // best effort; exists already
      }
    }
    return t
  }
  const [subsTable, sentTable, rlTable] = await Promise.all([table('subscribers'), table('sentposts'), table('ratelimits')])
  const now = () => Date.now()
  const log = (...a) => console.log('notify:', ...a)
  const mailer = createMailer({
    client: new EmailClient(env.ACS_CONNECTION_STRING, { retryOptions: { maxRetries: 0 } }),
    log,
  })

  const isLive = async (url) => {
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000) })
      await res.body?.cancel()
      return res.status === 200
    } catch {
      return false
    }
  }

  const s = await runNotify({
    posts,
    sentStore: createSentStore({ table: sentTable, now }),
    subscribers: createSubscriberStore({ table: subsTable, now }),
    mailer,
    isLive,
    sweepRateLimits: () => sweepRateLimits({ table: rlTable, now, windowMs: RATE_WINDOW_MS }),
    config,
    maxSends: max,
    spacingMs: 13000,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    dryRun,
    log,
  })
  console.log(
    `notify: seeded=${s.seeded} posts=${s.posts} sent=${s.sent} failed=${s.failed} throttled=${s.throttled} remaining=${s.remaining}`,
  )
  if (s.failed > 0) process.exitCode = 1
}
