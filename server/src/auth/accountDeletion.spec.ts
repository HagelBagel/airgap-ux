// Guard for the account-deletion promise (ADR 0001, privacy): deleting a users
// row leaves nothing of that User behind. Passes today because every foreign key
// cascades; it fails if someone adds a table without ON DELETE CASCADE.
// Not covered here: a Segment that has a Participant (separate bug, own spec).

import { describe, expect, it } from 'vitest'
import type pg from 'pg'
import { createSession } from './sessions.ts'
import { createUserWithPassword } from './users.ts'
import { insertProject, useTestTransaction } from '../test/testDb.ts'

const { db } = useTestTransaction()

const PROJECT_TABLES = [
  'transcripts',
  'segments',
  'participants',
  'excerpts',
  'tags',
  'excerpt_tags',
  'insights',
  'insight_excerpts',
  'job_cards',
  'outcome_ratings',
  'rating_excerpts',
]

async function one(client: pg.Client, sql: string, params: unknown[]): Promise<string> {
  const { rows } = await client.query<{ id: string }>(sql, params)
  return rows[0]!.id
}

// A Project with a row in every table below it. The Segment has no Participant.
async function fillProject(client: pg.Client, ownerId: string, name: string): Promise<string> {
  const p = await insertProject(client, ownerId, name)
  const transcript = await one(
    client,
    `INSERT INTO transcripts (project_id, title, raw_text, content_hash, source)
     VALUES ($1, 'Interview', 'Hello there', 'hash', 'upload') RETURNING id`,
    [p],
  )
  const segment = await one(
    client,
    `INSERT INTO segments (project_id, transcript_id, ordinal, text, start_char, end_char)
     VALUES ($1, $2, 0, 'Hello there', 0, 11) RETURNING id`,
    [p, transcript],
  )
  const participant = await one(
    client,
    `INSERT INTO participants (project_id, label, role) VALUES ($1, 'P1', 'participant') RETURNING id`,
    [p],
  )
  const excerpt = await one(
    client,
    'INSERT INTO excerpts (project_id, segment_id, start_offset, end_offset) VALUES ($1, $2, 0, 5) RETURNING id',
    [p, segment],
  )
  const tag = await one(client, `INSERT INTO tags (project_id, name) VALUES ($1, 'pain') RETURNING id`, [p])
  await client.query('INSERT INTO excerpt_tags (project_id, excerpt_id, tag_id) VALUES ($1, $2, $3)', [p, excerpt, tag])
  const insight = await one(
    client,
    `INSERT INTO insights (project_id, title, body) VALUES ($1, 'T', 'B') RETURNING id`,
    [p],
  )
  await client.query('INSERT INTO insight_excerpts (project_id, insight_id, excerpt_id) VALUES ($1, $2, $3)', [
    p,
    insight,
    excerpt,
  ])
  const card = await one(
    client,
    `INSERT INTO job_cards (project_id, description, origin) VALUES ($1, 'Do x', 'manual') RETURNING id`,
    [p],
  )
  const rating = await one(
    client,
    `INSERT INTO outcome_ratings (project_id, job_card_id, participant_id, importance, satisfaction)
     VALUES ($1, $2, $3, 8, 3) RETURNING id`,
    [p, card, participant],
  )
  await client.query('INSERT INTO rating_excerpts (project_id, rating_id, excerpt_id) VALUES ($1, $2, $3)', [
    p,
    rating,
    excerpt,
  ])
  return p
}

async function rowsFor(client: pg.Client, userId: string, projectId: string) {
  const counts: Record<string, number> = {}
  const own = await client.query(
    `SELECT
       (SELECT count(*)::int FROM users WHERE id = $1) AS users,
       (SELECT count(*)::int FROM password_credentials WHERE user_id = $1) AS password_credentials,
       (SELECT count(*)::int FROM sessions WHERE user_id = $1) AS sessions,
       (SELECT count(*)::int FROM projects WHERE owner_id = $1) AS projects`,
    [userId],
  )
  Object.assign(counts, own.rows[0])
  for (const table of PROJECT_TABLES) {
    const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${table} WHERE project_id = $1`, [projectId])
    counts[table] = rows[0].n
  }
  return counts
}

describe('deleting a User', () => {
  it('leaves nothing owned by that User and keeps every row of another User', async () => {
    const gone = await createUserWithPassword(db(), 'gone@example.test', 'correct horse battery')
    const stays = await createUserWithPassword(db(), 'stays@example.test', 'correct horse battery')
    await createSession(db(), gone)
    await createSession(db(), stays)
    const goneProject = await fillProject(db(), gone, 'Gone study')
    const staysProject = await fillProject(db(), stays, 'Stays study')
    const before = await rowsFor(db(), stays, staysProject)

    await db().query('DELETE FROM users WHERE id = $1', [gone])

    const after = await rowsFor(db(), gone, goneProject)
    expect(Object.values(after).every((n) => n === 0)).toBe(true)
    expect(Object.keys(after)).toHaveLength(4 + PROJECT_TABLES.length)
    expect(await rowsFor(db(), stays, staysProject)).toEqual(before)
    expect(before.projects).toBe(1)
    expect(before.transcripts).toBe(1)
  })
})
