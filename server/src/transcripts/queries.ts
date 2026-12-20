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
  toTranscriptListDto,
  type SegmentRow,
  type TranscriptDto,
  type TranscriptListDto,
  type TranscriptRow,
} from './dto.ts'

const OWNED_PROJECT_SQL = `SELECT id FROM projects WHERE id = $1 AND owner_id = $2`

const LIST_SQL = `SELECT id, title, original_filename, created_at FROM transcripts
  WHERE project_id = $1
  ORDER BY created_at DESC, id`

const GET_SQL = `SELECT id, title, original_filename, created_at FROM transcripts
  WHERE id = $1 AND project_id = $2`

const SEGMENTS_SQL = `SELECT id, ordinal, participant_id, speaker_label, text, start_char, end_char
  FROM segments WHERE transcript_id = $1 AND project_id = $2
  ORDER BY ordinal`

export async function listTranscripts(
  db: Db,
  ownerId: string,
  projectId: string,
): Promise<TranscriptListDto[] | null> {
  if (!(await ownsProject(db, ownerId, projectId))) return null
  const { rows } = await db.query<TranscriptRow>(LIST_SQL, [projectId])
  return rows.map(toTranscriptListDto)
}

export async function getTranscript(
  db: Db,
  ownerId: string,
  projectId: string,
  transcriptId: string,
): Promise<TranscriptDto | null> {
  if (!(await ownsProject(db, ownerId, projectId))) return null
  return readTranscript(db, projectId, transcriptId)
}

async function ownsProject(db: Db, ownerId: string, projectId: string): Promise<boolean> {
  const { rows } = await db.query(OWNED_PROJECT_SQL, [projectId, ownerId])
  return rows.length === 1
}

async function readTranscript(db: Db, projectId: string, transcriptId: string): Promise<TranscriptDto | null> {
  const t = await db.query<TranscriptRow>(GET_SQL, [transcriptId, projectId])
  const row = t.rows[0]
  if (!row) return null
  const s = await db.query<SegmentRow>(SEGMENTS_SQL, [transcriptId, projectId])
  return { ...toTranscriptListDto(row), segments: s.rows.map(toSegmentDto) }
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
      const ids = located.map((s) => (s.speaker === null ? null : participantIds.get(s.speaker.toLowerCase())!))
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

    const transcript = (await readTranscript(tx, projectId, transcriptId))!
    return {
      kind: 'created',
      transcript,
      speakers: detected.map((s) => ({ name: s.name, label: labelByKey.get(s.key)! })),
    }
  })
}
