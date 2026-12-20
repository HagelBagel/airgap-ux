/**
 * The open Project's transcripts, the one being viewed, and the state of an
 * upload. The name-to-label list (`lastSpeakers`) is personal data: it lives
 * in memory only, is never persisted or logged, and is cleared by reset()
 * (Project switch, sign-out) and clearUpload() (dismiss, start over).
 */

import { defineStore } from 'pinia'
import { readonly, ref } from 'vue'
import * as transcriptsApi from '../services/api/transcriptsApi'
import { messageOf } from '../services/api/messageOf'
import type { ExistingTranscript, SpeakerLabel, Transcript, TranscriptSummary, UploadInput } from '../services/api/transcriptsApi'

export type UploadStatus = 'idle' | 'uploading' | 'done' | 'duplicate' | 'error'
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export const useTranscriptsStore = defineStore('transcripts', () => {
  const transcripts = ref<TranscriptSummary[]>([])
  const listStatus = ref<LoadStatus>('idle')
  const listError = ref<string | null>(null)
  const selected = ref<Transcript | null>(null)
  const selectStatus = ref<LoadStatus>('idle')
  const selectError = ref<string | null>(null)
  const uploadStatus = ref<UploadStatus>('idle')
  const duplicate = ref<ExistingTranscript | null>(null)
  const lastSpeakers = ref<SpeakerLabel[]>([])
  const error = ref<string | null>(null)

  // Uploaded in this session, newest first. A list answer that was already on
  // its way when an upload finished does not know them, so they are merged in.
  let added: TranscriptSummary[] = []

  // Bumped by reset(): an answer for work started before it is dropped.
  let generation = 0
  // Latest request of each kind wins.
  let loadToken = 0
  let selectToken = 0

  async function load(projectId: string): Promise<void> {
    const mine = generation
    const token = ++loadToken
    listStatus.value = 'loading'
    listError.value = null
    try {
      const list = await transcriptsApi.listTranscripts(projectId)
      if (mine !== generation || token !== loadToken) return
      transcripts.value = mergeAdded(list)
      listStatus.value = 'ready'
    } catch (e) {
      if (mine !== generation || token !== loadToken) return
      listError.value = messageOf(e)
      listStatus.value = 'error'
    }
  }

  /** Loads one transcript with its segments. */
  async function select(projectId: string, transcriptId: string): Promise<void> {
    const mine = generation
    const token = ++selectToken
    selected.value = null
    selectStatus.value = 'loading'
    selectError.value = null
    try {
      const transcript = await transcriptsApi.getTranscript(projectId, transcriptId)
      if (mine !== generation || token !== selectToken) return
      selected.value = transcript
      selectStatus.value = 'ready'
    } catch (e) {
      if (mine !== generation || token !== selectToken) return
      selectError.value = messageOf(e)
      selectStatus.value = 'error'
    }
  }

  /**
   * Uploads a transcript. API errors are recorded in the state, not
   * rethrown. A second call while one is running is ignored, so a double
   * click cannot send the same upload twice.
   */
  async function upload(projectId: string, input: UploadInput): Promise<void> {
    if (uploadStatus.value === 'uploading') return
    const mine = generation
    uploadStatus.value = 'uploading'
    duplicate.value = null
    lastSpeakers.value = []
    error.value = null
    try {
      const result = await transcriptsApi.uploadTranscript(projectId, input)
      // Another Project or user since: this answer is not theirs to see.
      if (mine !== generation) return
      lastSpeakers.value = result.speakers
      const { id, title, originalFilename, createdAt } = result.transcript
      const summary = { id, title, originalFilename, createdAt }
      added = [summary, ...added.filter((t) => t.id !== summary.id)]
      transcripts.value = [summary, ...transcripts.value.filter((t) => t.id !== summary.id)]
      uploadStatus.value = 'done'
    } catch (e) {
      if (mine !== generation) return
      const existing = transcriptsApi.existingOf(e)
      if (existing) {
        duplicate.value = existing
        uploadStatus.value = 'duplicate'
      } else {
        error.value = messageOf(e)
        uploadStatus.value = 'error'
      }
    }
  }

  /** The server's list (newest first) with this session's uploads the list may lack on top. */
  function mergeAdded(list: TranscriptSummary[]): TranscriptSummary[] {
    const known = new Set(list.map((t) => t.id))
    return [...added.filter((t) => !known.has(t.id)), ...list]
  }

  /**
   * Forgets the outcome of the last upload, including the name list. Does
   * nothing while an upload runs; reset() always works.
   */
  function clearUpload(): void {
    if (uploadStatus.value === 'uploading') return
    forgetUpload()
  }

  function forgetUpload(): void {
    uploadStatus.value = 'idle'
    duplicate.value = null
    lastSpeakers.value = []
    error.value = null
  }

  /** Forgets everything; for a Project switch and sign-out. */
  function reset(): void {
    generation++
    loadToken++
    selectToken++
    transcripts.value = []
    added = []
    listStatus.value = 'idle'
    listError.value = null
    selected.value = null
    selectStatus.value = 'idle'
    selectError.value = null
    forgetUpload()
  }

  return {
    transcripts: readonly(transcripts),
    listStatus: readonly(listStatus),
    listError: readonly(listError),
    selected: readonly(selected),
    selectStatus: readonly(selectStatus),
    selectError: readonly(selectError),
    uploadStatus: readonly(uploadStatus),
    duplicate: readonly(duplicate),
    lastSpeakers: readonly(lastSpeakers),
    error: readonly(error),
    load,
    select,
    upload,
    clearUpload,
    reset,
  }
})
