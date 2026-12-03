// Subscriber store over a TableClient subset (getEntity, upsertEntity, deleteEntity, listEntities).

const PK = 'sub'

export function createSubscriberStore({ table, now }) {
  const iso = () => new Date(Number(now())).toISOString()

  return {
    async get(key) {
      try {
        return await table.getEntity(PK, key)
      } catch (err) {
        if (err?.statusCode === 404) return null
        throw err
      }
    },

    async upsertPending({ key, email, confirmHash, confirmExpires }) {
      await table.upsertEntity(
        {
          partitionKey: PK,
          rowKey: key,
          email,
          status: 'pending',
          confirmHash,
          confirmExpires,
          subscribedAt: iso(),
        },
        'Replace',
      )
    },

    async confirm(key) {
      try {
        // updateEntity fails on a missing row, so a removed subscriber is never recreated.
        await table.updateEntity(
          { partitionKey: PK, rowKey: key, status: 'confirmed', confirmedAt: iso() },
          'Merge',
        )
        return true
      } catch (err) {
        if (err?.statusCode === 404) return false
        throw err
      }
    },

    async remove(key) {
      try {
        await table.deleteEntity(PK, key)
      } catch (err) {
        if (err?.statusCode !== 404) throw err
      }
    },

    async listConfirmed() {
      const out = []
      const filter = `PartitionKey eq '${PK}' and status eq 'confirmed'`
      for await (const e of table.listEntities({ queryOptions: { filter } })) {
        if (typeof e.email === 'string' && e.email) out.push({ email: e.email, key: e.rowKey })
      }
      return out
    },

    async sweepExpiredPending() {
      const t = Number(now())
      const filter = `PartitionKey eq '${PK}' and status eq 'pending'`
      let n = 0
      for await (const e of table.listEntities({ queryOptions: { filter } })) {
        if (e.status === 'pending' && Date.parse(e.confirmExpires) < t) {
          await table.deleteEntity(PK, e.rowKey)
          n += 1
        }
      }
      return n
    },
  }
}
