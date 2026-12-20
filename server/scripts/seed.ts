// Runs db/seed.sql against DATABASE_URL. Kept out of dbmate on purpose: a
// migration describes the schema every environment shares, while the seed is
// dev-only data that production must never get. The seed User gets a known
// password so you can sign in; it is hashed here, never stored in the SQL.

import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { hashPassword } from '../src/auth/passwords.ts'

// Must match the User ID in db/seed.sql.
const SEED_USER_ID = '00000000-0000-4000-8000-000000000001'
const SEED_PASSWORD = 'dev-password-1234'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set.')
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to seed dev data with NODE_ENV=production.')
}

const sql = await readFile(new URL('../../db/seed.sql', import.meta.url), 'utf8')
const client = new pg.Client({ connectionString: databaseUrl })
await client.connect()
try {
  await client.query(sql)
  // Upsert: works when the User exists without a credential, and when run twice.
  await client.query(
    `INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()`,
    [SEED_USER_ID, await hashPassword(SEED_PASSWORD)],
  )
  console.log('Seeded', new URL(databaseUrl).pathname.slice(1))
} finally {
  await client.end()
}
