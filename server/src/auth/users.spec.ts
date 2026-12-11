import { describe, expect, it } from 'vitest'
import { createUserWithPassword } from './users.ts'
import { useTestTransaction } from '../test/testDb.ts'

const { db } = useTestTransaction()

describe('createUserWithPassword', () => {
  it('inserts the User and an argon2id credential, and returns the User id', async () => {
    const id = await createUserWithPassword(db(), 'a@example.test', 'twelve chars ok')

    const { rows } = await db().query<{ password_hash: string }>(
      'SELECT password_hash FROM password_credentials WHERE user_id = $1',
      [id],
    )
    expect(rows[0]?.password_hash.startsWith('$argon2id$')).toBe(true)
  })

  it('rejects passwords shorter than 12 or longer than 128 characters', async () => {
    await expect(createUserWithPassword(db(), 'b@example.test', 'x'.repeat(11))).rejects.toThrow()
    await expect(createUserWithPassword(db(), 'c@example.test', 'x'.repeat(129))).rejects.toThrow()
    const { rows } = await db().query('SELECT 1 FROM users WHERE email IN ($1, $2)', [
      'b@example.test',
      'c@example.test',
    ])
    expect(rows).toHaveLength(0)
  })
})
