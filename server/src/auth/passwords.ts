// Password hashing per ADR 0006: argon2id at OWASP's minimum. The hash is a
// PHC string, so the parameters travel with it and can be raised later.

import argon2 from 'argon2'

export const MIN_PASSWORD_LENGTH = 12
export const MAX_PASSWORD_LENGTH = 128

const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // KiB, i.e. 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const

/** Length in characters (code points), as NIST SP 800-63B counts it. */
function passwordLength(password: string): number {
  return [...password].length
}

/** Over the cap: never give such a password to the hasher. */
export function passwordTooLong(password: string): boolean {
  return passwordLength(password) > MAX_PASSWORD_LENGTH
}

export function passwordLengthOk(password: string): boolean {
  return passwordLength(password) >= MIN_PASSWORD_LENGTH && !passwordTooLong(password)
}

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, OPTIONS)
}

/** False for a wrong password and for a malformed hash; never throws. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password)
  } catch {
    return false
  }
}

let dummyHash: Promise<string> | undefined

/**
 * A valid hash (of a random password) with the same parameters as real ones.
 * Verifying against it when the email is unknown keeps the response time the
 * same as for a known email.
 */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(`dummy-${Math.random()}-${Date.now()}`)
  return dummyHash
}
