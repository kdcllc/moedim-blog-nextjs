// New-post newsletter run logic. SDK-free and fs-free: every collaborator is injected.
import { newPostMessage, MailThrottledError } from './mailer.mjs'
import { unsubToken } from './tokens.mjs'

/** `YYYY/M/D` (any separators) -> UTC midnight; a Date passes through. Same rule as scripts/gen-rss.js. */
export function parsePostDate(value) {
  if (value instanceof Date) return value
  const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(value).trim())
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return new Date(value)
}

export function postUrl(siteUrl, slug) {
  return `${String(siteUrl).replace(/\/+$/, '')}/posts/${slug}`
}

export function planRun({ posts, records }) {
  if (!records || records.size === 0) return { seed: true, pending: [] }
  const pending = posts
    .filter((p) => {
      const r = records.get(p.slug)
      return !r || !r.done
    })
    .sort((a, b) => {
      const ta = parsePostDate(a.date).getTime()
      const tb = parsePostDate(b.date).getTime()
      const na = Number.isNaN(ta)
      const nb = Number.isNaN(tb)
      if (na !== nb) return na ? 1 : -1
      if (!na && ta !== tb) return ta - tb
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
    })
  return { seed: false, pending }
}

const POST_PK = 'post'
const delPk = (slug) => `d-${slug}`
const is404 = (e) => e?.statusCode === 404

/** Sent-posts store over a TableClient subset (getEntity, upsertEntity, listEntities). */
export function createSentStore({ table, now }) {
  const iso = () => new Date(Number(now())).toISOString()
  return {
    async hasAny() {
      const filter = `PartitionKey eq '${POST_PK}'`
      for await (const _ of table.listEntities({ queryOptions: { filter } })) return true
      return false
    },
    async getPost(slug) {
      try {
        const e = await table.getEntity(POST_PK, slug)
        return { slug, title: e.title, done: e.done === true, recipients: Number(e.recipients) || 0 }
      } catch (err) {
        if (is404(err)) return null
        throw err
      }
    },
    async upsertPost({ slug, title, done, recipients }) {
      await table.upsertEntity(
        {
          partitionKey: POST_PK,
          rowKey: slug,
          title: String(title ?? ''),
          done: Boolean(done),
          recipients: Number(recipients) || 0,
          updatedAt: iso(),
        },
        'Replace',
      )
    },
    async hasDelivery(slug, key) {
      try {
        await table.getEntity(delPk(slug), key)
        return true
      } catch (err) {
        if (is404(err)) return false
        throw err
      }
    },
    async recordDelivery(slug, key, failed = false) {
      await table.upsertEntity(
        { partitionKey: delPk(slug), rowKey: key, sentAt: iso(), failed: Boolean(failed) },
        'Replace',
      )
    },
  }
}

export const maskEmail = (email) => {
  const s = String(email)
  const i = s.lastIndexOf('@')
  return i < 1 ? '***' : `${s[0]}***${s.slice(i)}`
}

export async function runNotify({
  posts,
  sentStore,
  subscribers,
  mailer,
  isLive,
  sweepRateLimits,
  config,
  maxSends = 6,
  spacingMs = 13000,
  sleep,
  dryRun = false,
  log = () => {},
}) {
  const summary = { seeded: 0, posts: 0, sent: 0, failed: 0, throttled: false, remaining: 0 }

  if (!dryRun) {
    for (const [name, fn] of [
      ['sweepExpiredPending', () => subscribers.sweepExpiredPending()],
      ['sweepRateLimits', () => sweepRateLimits?.()],
    ]) {
      try {
        await fn()
      } catch (err) {
        log(`cleanup ${name} failed`, err?.statusCode ?? err?.code ?? err?.name)
      }
    }
  }

  const records = new Map()
  const seed = !(await sentStore.hasAny())
  if (!seed) {
    for (const p of posts) {
      const r = await sentStore.getPost(p.slug)
      if (r) records.set(p.slug, r)
    }
  }
  const plan = seed ? { seed: true, pending: [] } : planRun({ posts, records })

  if (plan.seed) {
    for (const p of posts) {
      if (!dryRun) await sentStore.upsertPost({ slug: p.slug, title: p.title, done: true, recipients: 0 })
    }
    summary.seeded = posts.length
    log(`${dryRun ? 'dry run: would seed' : 'seeded'} ${posts.length} post(s); nothing sent`)
    return summary
  }

  summary.posts = plan.pending.length
  if (!plan.pending.length) {
    log('no pending posts')
    return summary
  }

  const subs = [...(await subscribers.listConfirmed())].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  let attempts = 0
  let stopped = false

  for (const p of plan.pending) {
    const url = postUrl(config.siteUrl, p.slug)
    if (!stopped) {
      let live = false
      try {
        live = (await isLive(url)) === true
      } catch {
        live = false
      }
      if (!live) {
        log(`skip ${p.slug}: not live yet`)
        for (const s of subs) if (!(await sentStore.hasDelivery(p.slug, s.key))) summary.remaining += 1
        continue
      }
    }

    const todo = []
    for (const s of subs) if (!(await sentStore.hasDelivery(p.slug, s.key))) todo.push(s)

    if (dryRun) {
      log(`plan: ${p.slug} -> ${todo.length} of ${subs.length} subscriber(s)`)
      for (const s of todo) log(`  would send to ${maskEmail(s.email)}`)
      summary.remaining += todo.length
      continue
    }
    if (stopped) {
      summary.remaining += todo.length
      continue
    }

    if (!records.get(p.slug)) {
      await sentStore.upsertPost({ slug: p.slug, title: p.title, done: false, recipients: 0 })
    }

    let left = todo.length
    for (const s of todo) {
      if (attempts >= maxSends) {
        stopped = true
        break
      }
      if (attempts > 0) await sleep(spacingMs)
      attempts += 1
      const message = newPostMessage({
        from: config.mailFrom,
        to: s.email,
        post: { title: p.title, description: p.description, url },
        unsubscribeUrl: `${String(config.siteUrl).replace(/\/+$/, '')}/api/unsubscribe?token=${unsubToken(s.key, config.unsubKey)}`,
      })
      try {
        await mailer.send(message)
      } catch (err) {
        if (err instanceof MailThrottledError) {
          summary.throttled = true
          stopped = true
          log('throttled; stopping the run')
          break
        }
        summary.failed += 1
        left -= 1
        await sentStore.recordDelivery(p.slug, s.key, true)
        log(`failed ${p.slug} to ${maskEmail(s.email)}`, err?.statusCode ?? err?.code ?? err?.name)
        continue
      }
      summary.sent += 1
      left -= 1
      try {
        await sentStore.recordDelivery(p.slug, s.key, false)
        log(`sent ${p.slug} to ${maskEmail(s.email)}`)
      } catch (err) {
        // Sent but not recorded: a rerun may re-send to this reader; better than failing the run.
        log(`delivery record failed for ${p.slug}`, err?.statusCode ?? err?.code ?? err?.name)
      }
    }

    if (left === 0) {
      await sentStore.upsertPost({ slug: p.slug, title: p.title, done: true, recipients: subs.length })
      log(`done ${p.slug}`)
    } else {
      summary.remaining += left
    }
  }
  return summary
}
