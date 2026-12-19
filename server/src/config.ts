// Reads the API's settings from the environment once, at start-up, so a bad
// setting stops the server before it serves a single request.

export interface Config {
  databaseUrl: string
  port: number
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const databaseUrl = env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set.')
  }

  const port = Number(env.API_PORT ?? 3001)
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('API_PORT must be a positive integer.')
  }

  return { databaseUrl, port }
}
