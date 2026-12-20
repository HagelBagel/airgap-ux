import { describe, expect, it } from 'vitest'
import { loadConfig } from './config.ts'

const base = { DATABASE_URL: 'postgres://localhost/airgap' }

describe('loadConfig', () => {
  it('reads DATABASE_URL and a default port, and returns no dev User', () => {
    expect(loadConfig(base)).toEqual({
      databaseUrl: 'postgres://localhost/airgap',
      port: 3001,
    })
  })

  it('ignores DEV_USER_ID, whether it is valid, malformed or set in production', () => {
    const dev = { ...base, DEV_USER_ID: '00000000-0000-4000-8000-000000000001' }

    expect(loadConfig(dev)).toEqual({ databaseUrl: base.DATABASE_URL, port: 3001 })
    expect(loadConfig({ ...dev, DEV_USER_ID: 'dev' })).toEqual({ databaseUrl: base.DATABASE_URL, port: 3001 })
    expect(loadConfig({ ...dev, NODE_ENV: 'production' })).toEqual({ databaseUrl: base.DATABASE_URL, port: 3001 })
  })

  it('refuses to start without DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL is not set.')
  })
})
