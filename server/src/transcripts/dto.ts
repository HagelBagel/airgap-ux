// Row shapes and the camelCase JSON the transcripts API sends.

export interface TranscriptRow {
  id: string
  title: string
  original_filename: string | null
  created_at: Date
}

export interface SegmentRow {
  id: string
  ordinal: number
  participant_id: string | null
  speaker_label: string | null
  text: string
  start_char: number
  end_char: number
}

export interface TranscriptSummaryDto {
  id: string
  title: string
  originalFilename: string | null
  /** ISO 8601. */
  createdAt: string
}

export interface SegmentDto {
  id: string
  ordinal: number
  participantId: string | null
  speakerLabel: string | null
  text: string
  /** UTF-16 offsets into the stored (name-replaced) text. */
  startChar: number
  endChar: number
}

export interface TranscriptDto extends TranscriptSummaryDto {
  segments: SegmentDto[]
}

export function toTranscriptSummaryDto(row: TranscriptRow): TranscriptSummaryDto {
  return {
    id: row.id,
    title: row.title,
    originalFilename: row.original_filename,
    createdAt: row.created_at.toISOString(),
  }
}

export function toSegmentDto(row: SegmentRow): SegmentDto {
  return {
    id: row.id,
    ordinal: row.ordinal,
    participantId: row.participant_id,
    speakerLabel: row.speaker_label,
    text: row.text,
    startChar: row.start_char,
    endChar: row.end_char,
  }
}

export const MAX_TEXT_BYTES = 1_000_000
export const MAX_FILENAME_LENGTH = 255

export type ParsedUpload =
  | { ok: true; filename: string; text: string }
  | { ok: false; error: string }

/**
 * Checks an upload body. Text must be 1 to 1,000,000 bytes of UTF-8 and not
 * only whitespace. A NUL character is rejected here because Postgres cannot
 * store it, and would otherwise answer with a 500.
 */
export function parseUpload(body: unknown): ParsedUpload {
  const input = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const { filename, text } = input
  if (typeof filename !== 'string' || filename.trim() === '') {
    return { ok: false, error: 'filename must be a non-empty string.' }
  }
  if (filename.length > MAX_FILENAME_LENGTH) {
    return { ok: false, error: `filename must be at most ${MAX_FILENAME_LENGTH} characters.` }
  }
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, error: 'text must not be empty.' }
  }
  if (filename.includes('\u0000') || text.includes('\u0000')) {
    return { ok: false, error: 'filename and text must not contain NUL characters.' }
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
    return { ok: false, error: `text must be at most ${MAX_TEXT_BYTES} bytes.` }
  }
  return { ok: true, filename, text }
}

/** The file name without its extension: "ana-interview.txt" becomes "ana-interview". */
export function titleFromFilename(filename: string): string {
  const dot = filename.lastIndexOf('.')
  const base = dot > 0 ? filename.slice(0, dot) : filename
  return base.trim() === '' ? filename.trim() : base.trim()
}
