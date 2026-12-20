const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Postgres answers a malformed UUID with an error (a 500); check it first so a bad id is a 400. */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}
