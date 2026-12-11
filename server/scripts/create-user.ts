// Creates a User with a password (ADR 0006: no open sign-up yet).
//
//   npm run user:create -- someone@example.com
//
// The email is an argument; the password is asked for on the terminal without
// echo, so it never lands in shell history or the process list. Piping it in
// also works (first line of stdin). Nothing sensitive is printed.

import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import pg from 'pg'
import { createUserWithPassword } from '../src/auth/users.ts'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set.')
}
const email = process.argv[2]
if (!email) {
  throw new Error('Usage: npm run user:create -- <email>')
}

let muted = false
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!muted) process.stdout.write(chunk)
    callback()
  },
})
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY })
process.stdout.write('Password (12-128 characters): ')
muted = true
const password = await rl.question('')
rl.close()
process.stdout.write('\n')

const client = new pg.Client({ connectionString: databaseUrl })
await client.connect()
try {
  const id = await createUserWithPassword(client, email, password)
  console.log(`Created user ${id}`)
} catch (error) {
  // pg's duplicate-key message quotes the email, so don't print it.
  if ((error as { code?: string }).code === '23505') {
    console.error('A user with that email already exists.')
  } else {
    console.error((error as Error).message)
  }
  process.exitCode = 1
} finally {
  await client.end()
}
