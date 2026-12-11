import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from './passwords.ts'

describe('passwords', () => {
  it('hashes with argon2id at the OWASP minimum and verifies only the right password', async () => {
    const hash = await hashPassword('correct horse battery')

    expect(hash.startsWith('$argon2id$')).toBe(true)
    expect(hash).toContain('m=19456,t=2,p=1')
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true)
    expect(await verifyPassword(hash, 'wrong horse battery!')).toBe(false)
  })
})
