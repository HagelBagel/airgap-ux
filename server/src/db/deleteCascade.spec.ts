import { describe, expect, it } from 'vitest'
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
  const sg = await db().query<{ id: string }>(
    `INSERT INTO segments (transcript_id, project_id, participant_id, ordinal, text, start_char, end_char)
     VALUES ($1, $2, $3, 0, 'Hello', 0, 5) RETURNING id`,
    [transcriptId, projectId, participantId],
  )
  return { userId, projectId, transcriptId, participantId, segmentId: sg.rows[0]!.id }
}

type Ids = Awaited<ReturnType<typeof setup>>

async function remaining(ids: Ids) {
  const { rows } = await db().query(
    `SELECT
       (SELECT count(*)::int FROM projects WHERE id = $1) AS projects,
       (SELECT count(*)::int FROM transcripts WHERE id = $2) AS transcripts,
       (SELECT count(*)::int FROM participants WHERE id = $3) AS participants,
       (SELECT count(*)::int FROM segments WHERE id = $4) AS segments`,
    [ids.projectId, ids.transcriptId, ids.participantId, ids.segmentId],
  )
  return rows[0]
}

// The deferred check would only fire at COMMIT, which these tests never reach
// (they ROLLBACK). Forcing it makes the test see what a real commit would.
async function checkConstraintsNow() {
  await db().query('SET CONSTRAINTS ALL IMMEDIATE')
}

describe('deleting rows that own Segments spoken by a Participant', () => {
  it('deleting the Project removes its Transcript, Participant and Segment', async () => {
    const ids = await setup()
    await db().query('DELETE FROM projects WHERE id = $1', [ids.projectId])
    await checkConstraintsNow()
    expect(await remaining(ids)).toEqual({ projects: 0, transcripts: 0, participants: 0, segments: 0 })
  })

  it('deleting the User removes the Project and everything under it', async () => {
    const ids = await setup()
    await db().query('DELETE FROM users WHERE id = $1', [ids.userId])
    await checkConstraintsNow()
    expect(await remaining(ids)).toEqual({ projects: 0, transcripts: 0, participants: 0, segments: 0 })
  })

  // Regression guard: passes before the fix too; it must keep passing after.
  it('deleting only the Participant is still rejected while Segments reference them', async () => {
    const { participantId } = await setup()
    // A failed statement aborts the transaction; the savepoint keeps it usable for afterEach.
    await db().query('SAVEPOINT before_delete')
    const deleteParticipant = async () => {
      await db().query('DELETE FROM participants WHERE id = $1', [participantId])
      await checkConstraintsNow()
    }
    await expect(deleteParticipant()).rejects.toMatchObject({ code: '23503' })
    await db().query('ROLLBACK TO SAVEPOINT before_delete')
  })
})
