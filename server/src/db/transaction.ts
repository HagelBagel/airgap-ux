import pg from 'pg'
import type { Db } from './pool.ts'

let savepointCounter = 0

/**
 * Runs `fn` in one transaction and gives it a connection to use.
 *
 * With a `pg.Pool` it checks out one client (a Pool runs each `query` on any
 * connection, so BEGIN through the Pool itself would not be a transaction),
 * commits, rolls back on error, and always releases the client.
 *
 * With anything else (the tests pass one `pg.Client` that is already inside
 * BEGIN) it uses a savepoint, so it never commits or rolls back the outer
 * transaction. That path needs a transaction to be open already.
 *
 * Constraints that are deferred to commit (segments -> participants) are only
 * checked by the Pool path's COMMIT.
 */
export async function withTransaction<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  if (db instanceof pg.Pool) {
    const client = await db.connect()
    let broken = false
    try {
      await client.query('BEGIN')
      try {
        const result = await fn(client)
        await client.query('COMMIT')
        return result
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch {
          // The connection is unusable; make the pool discard it.
          broken = true
        }
        throw error
      }
    } finally {
      client.release(broken)
    }
  }

  const name = `tx_${++savepointCounter}`
  await db.query(`SAVEPOINT ${name}`)
  try {
    const result = await fn(db)
    await db.query(`RELEASE SAVEPOINT ${name}`)
    return result
  } catch (error) {
    await db.query(`ROLLBACK TO SAVEPOINT ${name}`)
    throw error
  }
}
