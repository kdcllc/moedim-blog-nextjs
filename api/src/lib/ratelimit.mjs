// Table-backed fixed-window rate limiter. SDK-free: `table` is a TableClient subset.

export const RATE_WINDOW_MS = 3600000
const PK = 'rl'
const CLEAN_MAX = 25

const num = (v) => Number(v && typeof v === 'object' && 'value' in v ? v.value : v)
// Epoch milliseconds exceed Int32, which the Tables SDK would pick for a plain integer.
const dbl = (n) => ({ value: n, type: 'Double' })

async function cleanup(table, cutoff, max) {
  const filter = `PartitionKey eq '${PK}' and windowStart lt ${cutoff}.0`
  let n = 0
  for await (const e of table.listEntities({ queryOptions: { filter } })) {
    if (num(e.windowStart) >= cutoff) continue
    await table.deleteEntity(e.partitionKey, e.rowKey)
    n += 1
    if (n >= max) break
  }
  return n
}

export function createRateLimiter({ table, now, limit, windowMs, log }) {
  return {
    async check(key) {
      try {
        const t = Number(now())
        const windowStart = t - (t % windowMs)
        const rowKey = `${key}-${windowStart}`
        let count = 0
        try {
          const e = await table.getEntity(PK, rowKey)
          count = num(e.count) || 0
        } catch (err) {
          if (err?.statusCode !== 404) throw err
        }
        if (count >= limit) return false
        await table.upsertEntity(
          { partitionKey: PK, rowKey, count: count + 1, windowStart: dbl(windowStart) },
          'Replace',
        )
        try {
          await cleanup(table, windowStart - windowMs, CLEAN_MAX)
        } catch {
          // best effort
        }
        return true
      } catch (err) {
        log?.('ratelimit table error; failing open', err?.statusCode ?? err?.code ?? err?.name)
        return true
      }
    },
    /** True when the current window's count for `key` is below the limit. Read-only; fails open. */
    async peek(key) {
      try {
        const t = Number(now())
        const windowStart = t - (t % windowMs)
        try {
          const e = await table.getEntity(PK, `${key}-${windowStart}`)
          return (num(e.count) || 0) < limit
        } catch (err) {
          if (err?.statusCode !== 404) throw err
          return true
        }
      } catch (err) {
        log?.('ratelimit table error; failing open', err?.statusCode ?? err?.code ?? err?.name)
        return true
      }
    },
  }
}

/** Delete every rl entity older than the previous window; returns the count. */
export async function sweepRateLimits({ table, now, windowMs }) {
  const t = Number(now())
  const cutoff = t - (t % windowMs) - windowMs
  return cleanup(table, cutoff, Infinity)
}
