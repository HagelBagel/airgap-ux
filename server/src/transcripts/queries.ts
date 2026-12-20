// The SQL for the transcripts endpoints. Every statement is scoped through a
// Project the User owns; use placeholders, never string concatenation.
//
// Speaker names from recognised prefixes are used here only to pick labels
// and are never passed to a query.

import { createHash } from 'node:crypto'
import {
  detectSpeakers,
  replaceSpeakerPrefixes,
  speakerKey,
} from '../../../src/domain/transcript/speakerPrefix.ts'
import { parseTranscriptWithOffsets } from '../../../src/domain/transcript/parsePlainTextTranscript.ts'
import type { Db } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import {
  titleFromFilename,
  toSegmentDto,
  toTranscriptSummaryDto,
  type SegmentRow,
  type TranscriptDto,
  type TranscriptSummaryDto,
  type TranscriptRow,
} from './dto.ts'

const OWNED_PROJECT_SQL = `SELECT id FROM projects WHERE id = $1 AND owner_id = $2`

// The read queries join through projects so that owner_id is part of the SQL
// itself, not only of the ownership check before it.
const LIST_SQL = `SELECT t.id, t.title, t.original_filename, t.created_at
  FROM transcripts t JOIN projects p ON p.id = t.project_id
  WHERE t.project_id = $1 AND p.owner_id = $2
  ORDER BY t.created_at DESC, t.id`

const GET_SQL = `SELECT t.id, t.title, t.original_filename, t.created_at
  FROM transcripts t JOIN projects p ON p.id = t.project_id
  WHERE t.id = $1 AND t.project_id = $2 AND p.owner_id = $3`

const SEGMENTS_SQL = `SELECT s.id, s.ordinal, s.participant_id, s.speaker_label, s.text, s.start_char, s.end_char
  FROM segments s JOIN projects p ON p.id = s.project_id
  WHERE s.transcript_id = $1 AND s.project_id = $2 AND p.owner_id = $3
  ORDER BY s.ordinal`

export async function listTranscripts(
  db: Db,
  ownerId: string,
  projectId: string,
): Promise<TranscriptSummaryDto[] | null> {
  if (!(await ownsProject(db, ownerId, projectId))) return null
  const { rows } = await db.query<TranscriptRow>(LIST_SQL, [projectId, ownerId])
  return rows.map(toTranscriptSummaryDto)
}

export async function getTranscript(
  db: Db,
  ownerId: string,
  projectId: string,
  transcriptId: string,
): Promise<TranscriptDto | null> {
  if (!(await ownsProject(db, ownerId, projectId))) return null
  return readTranscript(db, ownerId, projectId, transcriptId)
}

async function ownsProject(db: Db, ownerId: string, projectId: string): Promise<boolean> {
  const { rows } = await db.query(OWNED_PROJECT_SQL, [projectId, ownerId])
  return rows.length === 1
}

async function readTranscript(
  db: Db,
  ownerId: string,
  projectId: string,
  transcriptId: string,
): Promise<TranscriptDto | null> {
  const t = await db.query<TranscriptRow>(GET_SQL, [transcriptId, projectId, ownerId])
  const row = t.rows[0]
  if (!row) return null
  const s = await db.query<SegmentRow>(SEGMENTS_SQL, [transcriptId, projectId, ownerId])
  return { ...toTranscriptSummaryDto(row), segments: s.rows.map(toSegmentDto) }
}

export type UploadResult =
  | { kind: 'not_found' }
  | { kind: 'duplicate'; existing: { id: string; title: string } }
  | { kind: 'created'; transcript: TranscriptDto; speakers: { name: string; label: string }[] }

/**
 * Stores one uploaded transcript with its Participants and segments in one
 * transaction. The owned Project row is locked first, so two uploads to the
 * same Project run one after the other: no duplicate labels, and a duplicate
 * hash cannot slip past the check.
 */
export function uploadTranscript(
  db: Db,
  ownerId: string,
  projectId: string,
  filename: string,
  text: string,
): Promise<UploadResult> {
  return withTransaction(db, async (tx): Promise<UploadResult> => {
    const locked = await tx.query(`${OWNED_PROJECT_SQL} FOR UPDATE`, [projectId, ownerId])
    if (locked.rows.length !== 1) return { kind: 'not_found' }

    // The hash is of the text as received, before names are replaced.
    const contentHash = createHash('sha256').update(text, 'utf8').digest('hex')
    const dup = await tx.query<{ id: string; title: string }>(
      `SELECT id, title FROM transcripts WHERE project_id = $1 AND content_hash = $2
       ORDER BY created_at, id LIMIT 1`,
      [projectId, contentHash],
    )
    if (dup.rows[0]) return { kind: 'duplicate', existing: dup.rows[0] }

    const labels = await tx.query<{ label: string }>('SELECT label FROM participants WHERE project_id = $1', [
      projectId,
    ])
    let next = 1
    for (const { label } of labels.rows) {
      const m = /^P(\d+)$/i.exec(label)
      if (m) next = Math.max(next, Number(m[1]) + 1)
    }

    const detected = detectSpeakers(text)
    const labelByKey = new Map(detected.map((s, i) => [s.key, `P${next + i}`]))
    const storedText = replaceSpeakerPrefixes(text, (name) => labelByKey.get(speakerKey(name))!)
    const located = parseTranscriptWithOffsets(storedText)

    const t = await tx.query<{ id: string }>(
      `INSERT INTO transcripts (project_id, title, original_filename, raw_text, content_hash, source)
       VALUES ($1, $2, $3, $4, $5, 'upload') RETURNING id`,
      [projectId, titleFromFilename(filename), filename, storedText, contentHash],
    )
    const transcriptId = t.rows[0]!.id

    const participantIds = new Map<string, string>()
    if (detected.length > 0) {
      const p = await tx.query<{ id: string; label: string }>(
        `INSERT INTO participants (project_id, label, role)
         SELECT $1, label, 'participant' FROM unnest($2::text[]) AS label
         RETURNING id, label`,
        [projectId, [...labelByKey.values()]],
      )
      for (const row of p.rows) participantIds.set(row.label.toLowerCase(), row.id)
    }

    if (located.length > 0) {
      // The text now holds labels, so a segment's speaker is already a label.
      const ids = located.map((s) => {
        if (s.speaker === null) return null
        const id = participantIds.get(s.speaker.toLowerCase())
        // A segment must never silently lose its participant.
        if (!id) throw new Error('A segment speaker has no Participant.')
        return id
      })
      await tx.query(
        `INSERT INTO segments (project_id, transcript_id, ordinal, participant_id, speaker_label, text, start_char, end_char)
         SELECT $1, $2, ordinal - 1, participant_id, speaker_label, text, start_char, end_char
         FROM unnest($3::uuid[], $4::text[], $5::text[], $6::int[], $7::int[])
           WITH ORDINALITY AS u(participant_id, speaker_label, text, start_char, end_char, ordinal)`,
        [
          projectId,
          transcriptId,
          ids,
          located.map((s) => s.speaker),
          located.map((s) => s.text),
          located.map((s) => s.startChar),
          located.map((s) => s.endChar),
        ],
      )
    }

    const transcript = (await readTranscript(tx, ownerId, projectId, transcriptId))!
    return {
      kind: 'created',
      transcript,
      speakers: detected.map((s) => ({ name: s.name, label: labelByKey.get(s.key)! })),
    }
  })
}
