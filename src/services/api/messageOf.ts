/** The message of a caught value, for showing to the user. */
export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
