// Talks to our own API under /api (see ADR 0005). The shapes mirror
// server/src/transcripts/dto.ts.

import { ApiError, request } from './apiClient'

export { ApiError }

export interface TranscriptSummary {
  id: string
  title: string
  originalFilename: string | null
  /** ISO 8601. */
  createdAt: string
}

export interface Segment {
  id: string
  ordinal: number
  participantId: string | null
  /** The Participant's pseudonymous label; null for text before the first speaker. */
  speakerLabel: string | null
  text: string
  /** UTF-16 offsets into the stored (name-replaced) text. */
  startChar: number
  endChar: number
}

export interface Transcript extends TranscriptSummary {
  segments: Segment[]
}

/** The name from the file and the label it became. Returned once; never stored. */
export interface SpeakerLabel {
  name: string
  label: string
}

/** The input of an upload: the file name and its text. */
export interface UploadInput {
  filename: string
  text: string
}

/** A transcript that is already stored, as named by a 409. */
export interface ExistingTranscript {
  id: string
  title: string
}

/** The 409 answer to an upload of text the Project already holds. */
export class DuplicateTranscriptError extends ApiError {
  readonly existing: ExistingTranscript

  constructor(message: string, existing: ExistingTranscript, body: unknown) {
    super(409, message, body)
    this.existing = existing
  }
}

/** The existing transcript a duplicate error names, or null for any other error. */
export function existingOf(e: unknown): ExistingTranscript | null {
  return e instanceof ApiError && e.status === 409 ? narrowExisting(e) : null
}

/** Reads `existing: {id, title}` off an object (the error body, or the error itself). */
function narrowExisting(body: unknown): ExistingTranscript | null {
  if (typeof body !== 'object' || body === null || !('existing' in body)) return null
  const x = body.existing
  if (typeof x === 'object' && x !== null && 'id' in x && 'title' in x && typeof x.id === 'string' && typeof x.title === 'string') {
    return { id: x.id, title: x.title }
  }
  return null
}

export interface UploadResult {
  transcript: Transcript
  speakers: SpeakerLabel[]
}

/** The server's limit on the text, in bytes of UTF-8. */
export const MAX_TEXT_BYTES = 1_000_000

const base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/transcripts`

export async function listTranscripts(projectId: string): Promise<TranscriptSummary[]> {
  return request<TranscriptSummary[]>(base(projectId))
}

export async function getTranscript(projectId: string, transcriptId: string): Promise<Transcript> {
  return request<Transcript>(`${base(projectId)}/${encodeURIComponent(transcriptId)}`)
}

/**
 * Uploads a transcript. A duplicate throws an ApiError with status 409 and
 * `existing` set to the transcript already stored.
 */
export async function uploadTranscript(
  projectId: string,
  input: UploadInput,
): Promise<UploadResult> {
  try {
    return await request<UploadResult>(base(projectId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: input.filename, text: input.text }),
    })
  } catch (e) {
    const existing = e instanceof ApiError && e.status === 409 ? narrowExisting(e.body) : null
    if (e instanceof ApiError && existing) throw new DuplicateTranscriptError(e.message, existing, e.body)
    throw e
  }
}
