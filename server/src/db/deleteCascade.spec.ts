import { describe, expect, it } from 'vitest'
import type pg from 'pg'
import { insertProject, insertUser, useTestTransaction } from '../test/testDb.ts'

const { db } = useTestTransaction()

// A Project with a Transcript, a Participant and one Segment spoken by them.
async function setup() {
  const userId = await insertUser(db(), 'owner@example.test')
  const projectId = await insertProject(db(), userId, 'Interviews')
  const t = await db().query<{ id: string }>(
    `INSERT INTO transcripts (project_id, title, raw_text, content_hash, source)
     VALUES ($1, 'T1', 'Hello', 'hash', 'upload') RETURNING id`,
    [projectId],
  )
  const p = await db().query<{ id: string }>(
    `INSERT INTO participants (project_id, label, role)
     VALUES ($1, 'P1', 'participant') RETURNING id`,
    [projectId],
  )
  const transcriptId = t.rows[0]!.id
  const participantId = p.rows[0]!.id
  await db().query(
    `INSERT INTO segments (transcript_id, project_id, participant_id, ordinal, text, start_char, end_char)
     VALUES ($1, $2, $3, 0, 'Hello', 0, 5)`,
    [transcriptId, projectId, participantId],
  )
  return { userId, projectId, participantId }
}

async function count(client: pg.Client, table: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`)
  return Number(rows[0]!.n)
}

// The deferred check would only fire at COMMIT, which these tests never reach
// (they ROLLBACK). Forcing it makes the test see what a real commit would.
async function checkConstraintsNow() {
  await db().query('SET CONSTRAINTS ALL IMMEDIATE')
}

describe('deleting rows that own Segments spoken by a Participant', () => {
  it('deleting the Project removes its Transcript, Participant and Segment', async () => {
    const { projectId } = await setup()
    await db().query('DELETE FROM projects WHERE id = $1', [projectId])
    await checkConstraintsNow()
    expect(await count(db(), 'transcripts')).toBe(0)
    expect(await count(db(), 'participants')).toBe(0)
    expect(await count(db(), 'segments')).toBe(0)
  })

  it('deleting the User removes the Project and everything under it', async () => {
    const { userId } = await setup()
    await db().query('DELETE FROM users WHERE id = $1', [userId])
    await checkConstraintsNow()
    expect(await count(db(), 'projects')).toBe(0)
    expect(await count(db(), 'participants')).toBe(0)
    expect(await count(db(), 'segments')).toBe(0)
  })

  // Regression guard: passes before the fix too; it must keep passing after.
  it('deleting only the Participant is still rejected while Segments reference them', async () => {
    const { participantId } = await setup()
    await db().query('SAVEPOINT before_delete')
    let failed = false
    try {
      await db().query('DELETE FROM participants WHERE id = $1', [participantId])
      await checkConstraintsNow()
    } catch (err) {
      failed = (err as { code?: string }).code === '23503'
    }
    expect(failed).toBe(true)
    await db().query('ROLLBACK TO SAVEPOINT before_delete')
  })
})
