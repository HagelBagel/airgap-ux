import type { Db } from '../db/pool.ts'
import { hashPassword, passwordLengthOk } from './passwords.ts'

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase()
}

// One statement, so the User and the credential exist together or not at all
// (works on a pool and on the single transaction connection the tests use).
const CREATE_USER_SQL = `WITH new_user AS (
  INSERT INTO users (email) VALUES ($1) RETURNING id
), new_credential AS (
  INSERT INTO password_credentials (user_id, password_hash)
  SELECT id, $2 FROM new_user
)
SELECT id FROM new_user;`

/** Creates a User with a password credential and returns the User id. */
export async function createUserWithPassword(db: Db, email: string, password: string): Promise<string> {
  if (!passwordLengthOk(password)) {
    throw new Error('The password must be 12 to 128 characters.')
  }
  const hash = await hashPassword(password)
  const { rows } = await db.query<{ id: string }>(CREATE_USER_SQL, [normaliseEmail(email), hash])
  const row = rows[0]
  if (!row) {
    throw new Error('CREATE_USER_SQL returned no row.')
  }
  return row.id
}

const FIND_USER_BY_ID_SQL = `SELECT id, email FROM users WHERE id = $1;`

export interface UserSummary {
  id: string
  email: string
}

export async function findUserById(db: Db, id: string): Promise<UserSummary | null> {
  const { rows } = await db.query<UserSummary>(FIND_USER_BY_ID_SQL, [id])
  return rows[0] ?? null
}

const FIND_CREDENTIAL_SQL = `SELECT u.id AS user_id, c.password_hash
FROM users u JOIN password_credentials c ON c.user_id = u.id
WHERE u.email = $1;`

export async function findPasswordCredential(
  db: Db,
  email: string,
): Promise<{ userId: string; passwordHash: string } | null> {
  const { rows } = await db.query<{ user_id: string; password_hash: string }>(FIND_CREDENTIAL_SQL, [
    normaliseEmail(email),
  ])
  const row = rows[0]
  return row ? { userId: row.user_id, passwordHash: row.password_hash } : null
}
