// Talks to our own API under /api (see ADR 0005). The shapes mirror
// server/src/transcripts/dto.ts.

import { request } from './apiClient'

export { ApiError } from './apiClient'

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
  input: { filename: string; text: string },
): Promise<UploadResult> {
  return request<UploadResult>(base(projectId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: input.filename, text: input.text }),
  })
}
