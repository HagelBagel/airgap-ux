import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ResearchDashboard from './ResearchDashboard.vue'
import { useResearchStore } from '../stores/useResearchStore'
import { setAnalysisProviderFactory } from '../stores/useResearchStore'
import * as projectsApi from '../services/api/projectsApi'
import * as transcriptsApi from '../services/api/transcriptsApi'
import FileDropzone from '../components/upload/FileDropzone.vue'
import { UNKNOWN_SPEAKER } from '../domain/transcript/parsePlainTextTranscript'

vi.mock('../services/api/projectsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof projectsApi>()),
  listProjects: vi.fn(),
}))

vi.mock('../services/api/transcriptsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof transcriptsApi>()),
  listTranscripts: vi.fn(),
  getTranscript: vi.fn(),
  uploadTranscript: vi.fn(),
}))

const onboarding = { id: 'p1', name: 'Onboarding', createdAt: '2026-11-06T09:30:00.000Z' }
const pilot = { id: 'p2', name: 'Pilot', createdAt: '2026-11-06T10:00:00.000Z' }
const summary = { id: 't1', title: 'ana-interview', originalFilename: 'ana-interview.txt', createdAt: '2026-12-20T09:00:00.000Z' }
const segment = { id: 's1', ordinal: 0, participantId: 'x', speakerLabel: 'P1', text: 'I need speed', startChar: 0, endChar: 16 }
const created = { transcript: { ...summary, segments: [segment] }, speakers: [{ name: 'Ana', label: 'P1' }] }

function deferred<T>() {
  let resolve!: (_value: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/projects/:id', component: ResearchDashboard, props: true },
    ],
  })
  await router.push(path)
  const wrapper = mount({ template: '<router-view />' }, {
    global: { plugins: [router], stubs: { ProcessingStatus: true, ResearchWorkbench: true } },
  })
  await flushPromises()
  return { wrapper, router }
}

type Wrapper = Awaited<ReturnType<typeof mountAt>>['wrapper']

const txt = (name = 'ana-interview.txt', body = 'Ana: I need speed\n') => new File([body], name, { type: 'text/plain' })

async function choose(wrapper: Wrapper, ...files: File[]) {
  wrapper.findComponent(FileDropzone).vm.$emit('files-selected', files)
  await flushPromises()
}

/** A file whose bytes arrive only when release() is called, whichever read method the app uses. */
function slowFile(body: string) {
  const file = txt('slow.txt', body)
  const gate = deferred<void>()
  const bytes = new TextEncoder().encode(body)
  Object.defineProperty(file, 'text', { value: () => gate.promise.then(() => body) })
  Object.defineProperty(file, 'arrayBuffer', { value: () => gate.promise.then(() => bytes.buffer) })
  return { file, release: () => gate.resolve() }
}

// The header's Start over button only exists once an analysis has made a current project.
const startOver = (wrapper: Wrapper) => wrapper.get('.dashboard__reset-btn')

async function analyseFirst(wrapper: Wrapper) {
  setAnalysisProviderFactory(() => ({
    analyze: () => Promise.resolve({ jobCards: [], usedFallback: false }),
    cancel: vi.fn(),
  }))
  await wrapper.get('[data-testid="transcript-item"]').trigger('click')
  await flushPromises()
  await wrapper.get('[data-testid="analyze-transcript"]').trigger('click')
  await flushPromises()
}

function fakeProvider(analyze: () => Promise<{ jobCards: never[]; usedFallback: boolean }>) {
  setAnalysisProviderFactory(() => ({ analyze, cancel: vi.fn() }))
}

describe('ResearchDashboard upload', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(projectsApi.listProjects).mockReset().mockResolvedValue([onboarding, pilot])
    vi.mocked(transcriptsApi.listTranscripts).mockReset().mockResolvedValue([summary])
    vi.mocked(transcriptsApi.getTranscript).mockReset().mockResolvedValue({ ...summary, segments: [segment] })
    vi.mocked(transcriptsApi.uploadTranscript).mockReset()
  })

  describe('while an upload runs', () => {
    async function uploading() {
      const run = deferred<transcriptsApi.UploadResult>()
      vi.mocked(transcriptsApi.uploadTranscript).mockReturnValue(run.promise)
      const { wrapper } = await mountAt('/projects/p1')
      await analyseFirst(wrapper)
      await choose(wrapper, txt())
      await wrapper.get('[data-testid="confirm-upload"]').trigger('click')
      await flushPromises()
      return { wrapper, run }
    }

    it('P1: Cancel and Start over are disabled', async () => {
      const { wrapper } = await uploading()

      expect(wrapper.get('[data-testid="cancel-upload"]').attributes('disabled')).toBeDefined()
      expect(startOver(wrapper).attributes('disabled')).toBeDefined()
    })

    it('P2: the dropzone is disabled and a chosen file is ignored, so the preview stays', async () => {
      const { wrapper } = await uploading()

      expect((wrapper.findComponent(FileDropzone).props() as Record<string, unknown>).disabled).toBe(true)
      await choose(wrapper, txt('other.txt', 'Ben: hi\n'))

      expect(wrapper.text()).toContain('ana-interview.txt')
      expect(wrapper.text()).not.toContain('other.txt')
    })
  })

  it('P9: shows a pending state and, after an error, an alert and the preview kept for a retry', async () => {
    let fail!: (_reason: Error) => void
    vi.mocked(transcriptsApi.uploadTranscript).mockReturnValue(new Promise((_resolve, reject) => { fail = reject }))
    const { wrapper } = await mountAt('/projects/p1')
    await choose(wrapper, txt())
    await wrapper.get('[data-testid="confirm-upload"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Uploading')
    expect(wrapper.get('[data-testid="confirm-upload"]').attributes('disabled')).toBeDefined()

    fail(new transcriptsApi.ApiError(500, 'boom'))
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('boom')
    expect(wrapper.get('[data-testid="confirm-upload"]').attributes('disabled')).toBeUndefined()
  })

  it('P4: a file that is not valid UTF-8 is refused before the preview, asking for UTF-8', async () => {
    const { wrapper } = await mountAt('/projects/p1')
    // "Søren: hej" in Windows-1252: the ø is the single byte 0xF8.
    const bytes = new Uint8Array([0x53, 0xf8, 0x72, 0x65, 0x6e, 0x3a, 0x20, 0x68, 0x65, 0x6a])

    await choose(wrapper, new File([bytes], 'soren.txt', { type: 'text/plain' }))

    expect(wrapper.get('[role="alert"]').text()).toMatch(/UTF-8/)
    expect(wrapper.find('[data-testid="detected-speaker"]').exists()).toBe(false)
    expect(transcriptsApi.uploadTranscript).not.toHaveBeenCalled()
  })

  it('P4: a UTF-8 file with a byte order mark still works and its first speaker is detected', async () => {
    const { wrapper } = await mountAt('/projects/p1')
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Ana: hi\n')])

    await choose(wrapper, new File([bytes], 'ana.txt', { type: 'text/plain' }))

    expect(wrapper.get('[data-testid="detected-speaker"]').text()).toBe('Ana')
  })

  it('P5: Start over while a file is still being read leaves no preview afterwards', async () => {
    const { wrapper } = await mountAt('/projects/p1')
    await analyseFirst(wrapper)
    const slow = slowFile('Ana: hi\n')
    await choose(wrapper, slow.file)

    await startOver(wrapper).trigger('click')
    slow.release()
    await flushPromises()

    expect(wrapper.find('[data-testid="detected-speaker"]').exists()).toBe(false)
  })

  describe('analysis', () => {
    async function openedTranscript() {
      const { wrapper } = await mountAt('/projects/p1')
      await wrapper.get('[data-testid="transcript-item"]').trigger('click')
      await flushPromises()
      return wrapper
    }

    it('P7: once an analysis is done the analyse button is disabled and a hint says to use Start over', async () => {
      fakeProvider(() => Promise.resolve({ jobCards: [], usedFallback: false }))
      const wrapper = await openedTranscript()
      expect(wrapper.find('[data-testid="analyze-hint"]').exists()).toBe(false)

      await wrapper.get('[data-testid="analyze-transcript"]').trigger('click')
      await flushPromises()

      expect(wrapper.get('[data-testid="analyze-transcript"]').attributes('disabled')).toBeDefined()
      expect(wrapper.get('[data-testid="analyze-hint"]').text()).toContain('Start over')
    })

    it('P8: Try again after a failed analysis clears the error but keeps the name list from the upload', async () => {
      fakeProvider(() => Promise.reject(new Error('model failed')))
      vi.mocked(transcriptsApi.uploadTranscript).mockResolvedValue(created)
      const { wrapper } = await mountAt('/projects/p1')
      await choose(wrapper, txt())
      await wrapper.get('[data-testid="confirm-upload"]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid="transcript-item"]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid="analyze-transcript"]').trigger('click')
      await flushPromises()
      expect(useResearchStore().error).toBe('model failed')

      await wrapper.get('.dashboard__error-retry').trigger('click')
      await flushPromises()

      expect(useResearchStore().error).toBeNull()
      expect(wrapper.get('[data-testid="speaker-label"]').text()).toContain('P1')
    })

    it('P9: a null speakerLabel reaches analyzeSegments as the parser\'s UNKNOWN_SPEAKER', async () => {
      vi.mocked(transcriptsApi.getTranscript).mockResolvedValue({
        ...summary,
        segments: [{ ...segment, participantId: null, speakerLabel: null }],
      })
      const analyze = vi.spyOn(useResearchStore(), 'analyzeSegments').mockResolvedValue()
      const wrapper = await openedTranscript()

      await wrapper.get('[data-testid="analyze-transcript"]').trigger('click')

      expect(analyze).toHaveBeenCalledWith([{ id: 's1', speakerId: UNKNOWN_SPEAKER, text: 'I need speed' }], 'Onboarding')
    })
  })

  describe('P9: refusals and drops', () => {
    it('cancel before confirm uploads nothing', async () => {
      const { wrapper } = await mountAt('/projects/p1')
      await choose(wrapper, txt())

      await wrapper.get('[data-testid="cancel-upload"]').trigger('click')

      expect(wrapper.find('[data-testid="detected-speaker"]').exists()).toBe(false)
      expect(transcriptsApi.uploadTranscript).not.toHaveBeenCalled()
    })

    it('a file over 1,000,000 bytes is refused with a message, before the preview', async () => {
      const { wrapper } = await mountAt('/projects/p1')

      await choose(wrapper, txt('big.txt', 'a'.repeat(1_000_001)))

      expect(wrapper.get('[role="alert"]').text()).not.toBe('')
      expect(wrapper.find('[data-testid="confirm-upload"]').exists()).toBe(false)
    })

    it('a non-.txt file is refused with a message', async () => {
      const { wrapper } = await mountAt('/projects/p1')
      const mp3 = new File(['x'], 'ana.mp3', { type: 'audio/mpeg' })

      await wrapper.get('.dropzone').trigger('drop', { dataTransfer: { files: [mp3] } })

      expect(wrapper.get('[role="alert"]').text()).toMatch(/txt/i)
      expect(wrapper.find('[data-testid="confirm-upload"]').exists()).toBe(false)
    })

    it('switching Project with a file chosen drops the preview', async () => {
      const { wrapper, router } = await mountAt('/projects/p1')
      await choose(wrapper, txt())
      expect(wrapper.find('[data-testid="detected-speaker"]').exists()).toBe(true)

      await router.push('/projects/p2')
      await flushPromises()

      expect(wrapper.find('[data-testid="detected-speaker"]').exists()).toBe(false)
    })
  })
})
