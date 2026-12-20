import pg from 'pg'
import { afterAll, describe, expect, it } from 'vitest'
import { withTransaction } from './transaction.ts'
import { insertUser, useTestTransaction } from '../test/testDb.ts'

describe('withTransaction with a single client already in a transaction', () => {
  const { db } = useTestTransaction()

  it('keeps the work on success and undoes only its own work on error', async () => {
    const me = await insertUser(db(), 'me@example.test')
    await withTransaction(db(), (tx) => tx.query('INSERT INTO projects (owner_id, name) VALUES ($1, $2)', [me, 'Kept']))
    await expect(
      withTransaction(db(), async (tx) => {
        await tx.query('INSERT INTO projects (owner_id, name) VALUES ($1, $2)', [me, 'Undone'])
        throw new Error('stop')
      }),
    ).rejects.toThrow('stop')

    const { rows } = await db().query('SELECT name FROM projects WHERE owner_id = $1', [me])
    expect(rows).toEqual([{ name: 'Kept' }])
  })
})

// The real Pool path commits for real, so it cleans up by deleting its User.
describe('withTransaction with a pg.Pool', () => {
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL })
  afterAll(() => pool.end())

  it('commits on success, rolls back on error and returns the connection', async () => {
    const me = await insertUser(pool as unknown as pg.Client, `tx-${Date.now()}@example.test`)
    try {
      await withTransaction(pool, (tx) => tx.query('INSERT INTO projects (owner_id, name) VALUES ($1, $2)', [me, 'Committed']))
      await expect(
        withTransaction(pool, async (tx) => {
          await tx.query('INSERT INTO projects (owner_id, name) VALUES ($1, $2)', [me, 'Rolled back'])
          throw new Error('stop')
        }),
      ).rejects.toThrow('stop')

      const { rows } = await pool.query('SELECT name FROM projects WHERE owner_id = $1', [me])
      expect(rows).toEqual([{ name: 'Committed' }])
      expect(pool.waitingCount).toBe(0)
      expect(pool.idleCount).toBe(pool.totalCount)
    } finally {
      await pool.query('DELETE FROM users WHERE id = $1', [me])
    }
  })
})
