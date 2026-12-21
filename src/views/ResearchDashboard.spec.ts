import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ResearchDashboard from './ResearchDashboard.vue'
import { useResearchStore } from '../stores/useResearchStore'
import * as projectsApi from '../services/api/projectsApi'
import * as transcriptsApi from '../services/api/transcriptsApi'
import FileDropzone from '../components/upload/FileDropzone.vue'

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

// The "Analyse sample transcript" button only exists in Mock Mode.
vi.mock('../featureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../featureFlags')>()),
  MOCK_MODE: true,
}))

const onboarding = { id: 'p1', name: 'Onboarding', createdAt: '2026-11-06T09:30:00.000Z' }
const pilot = { id: 'p2', name: 'Pilot', createdAt: '2026-11-06T10:00:00.000Z' }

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
    global: {
      plugins: [router],
      // The analysis UI is covered by its own specs; here only the Project wiring matters.
      stubs: { ProcessingStatus: true, ResearchWorkbench: true },
    },
  })
  await flushPromises()
  return { wrapper, router }
}

describe('ResearchDashboard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(projectsApi.listProjects).mockReset()
    vi.mocked(projectsApi.listProjects).mockResolvedValue([onboarding, pilot])
    vi.mocked(transcriptsApi.listTranscripts).mockReset().mockResolvedValue([])
  })

  it("shows the Project's name and opens it in the research store", async () => {
    const research = useResearchStore()
    const openProject = vi.spyOn(research, 'openProject')

    const { wrapper } = await mountAt('/projects/p1')

    expect(wrapper.find('.dashboard__title').text()).toBe('Onboarding')
    expect(openProject).toHaveBeenCalledWith(onboarding)
  })

  it('shows the app name in the header and the Project name as the only <h1>', async () => {
    const { wrapper } = await mountAt('/projects/p1')

    const brand = wrapper.find('.app-header__brand')
    expect(brand.text()).toBe('AirGap UX')
    expect(brand.attributes('href')).toBe('/')
    const headings = wrapper.findAll('h1')
    expect(headings).toHaveLength(1)
    expect(headings[0].text()).toBe('Onboarding')
  })

  it('keeps the app name in the header while the Project is loading', async () => {
    vi.mocked(projectsApi.listProjects).mockReturnValue(new Promise(() => {}))

    const { wrapper } = await mountAt('/projects/p1')

    expect(wrapper.find('.app-header__brand').text()).toBe('AirGap UX')
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.text()).toContain('Loading project…')
  })

  it('opens the new Project when the route switches to another id', async () => {
    const research = useResearchStore()
    const openProject = vi.spyOn(research, 'openProject')
    const { wrapper, router } = await mountAt('/projects/p1')

    await router.push('/projects/p2')
    await flushPromises()

    expect(openProject).toHaveBeenLastCalledWith(pilot)
    expect(wrapper.find('.dashboard__title').text()).toBe('Pilot')
  })

  it('clears a refusal message when the route switches to another Project', async () => {
    const research = useResearchStore()
    vi.spyOn(research, 'analyzeSegments').mockRejectedValue(new Error('An analysis is already running.'))
    const { wrapper, router } = await mountAt('/projects/p1')

    await wrapper.find('.dashboard__import-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toBe('An analysis is already running.')

    await router.push('/projects/p2')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows "Project not found" for an unknown id', async () => {
    const research = useResearchStore()
    const openProject = vi.spyOn(research, 'openProject')

    const { wrapper } = await mountAt('/projects/nope')

    expect(wrapper.text()).toContain('Project not found.')
    expect(openProject).not.toHaveBeenCalled()
  })
})

describe('ResearchDashboard transcripts', () => {
  const summary = { id: 't1', title: 'ana-interview', originalFilename: 'ana-interview.txt', createdAt: '2026-12-20T09:00:00.000Z' }
  const segment = { id: 's1', ordinal: 0, participantId: 'x', speakerLabel: 'P1', text: 'I need speed', startChar: 0, endChar: 16 }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(projectsApi.listProjects).mockResolvedValue([onboarding, pilot])
    vi.mocked(transcriptsApi.listTranscripts).mockReset().mockResolvedValue([summary])
    vi.mocked(transcriptsApi.getTranscript).mockReset().mockResolvedValue({ ...summary, segments: [segment] })
    vi.mocked(transcriptsApi.uploadTranscript).mockReset()
  })

  it('shows the dropzone and the Project\'s transcripts; choosing one and analysing calls analyzeSegments with its segments', async () => {
    const research = useResearchStore()
    const analyze = vi.spyOn(research, 'analyzeSegments').mockResolvedValue()
    const { wrapper } = await mountAt('/projects/p1')

    expect(wrapper.findComponent(FileDropzone).exists()).toBe(true)
    expect(transcriptsApi.listTranscripts).toHaveBeenCalledWith('p1')
    const items = wrapper.findAll('[data-testid="transcript-item"]')
    expect(items.map((i) => i.text())).toEqual([expect.stringContaining('ana-interview')])

    await items[0].trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="analyze-transcript"]').trigger('click')

    expect(transcriptsApi.getTranscript).toHaveBeenCalledWith('p1', 't1')
    expect(analyze).toHaveBeenCalledWith([{ id: 's1', speakerId: 'P1', text: 'I need speed' }], 'Onboarding')
  })

  it('previews a chosen file, uploads only after confirm, then shows the name list; a duplicate shows a warning with no "upload anyway"', async () => {
    const { wrapper } = await mountAt('/projects/p1')
    const file = new File(['Ana: I need speed\n'], 'ana-interview.txt', { type: 'text/plain' })

    wrapper.findComponent(FileDropzone).vm.$emit('files-selected', [file])
    await flushPromises()
    expect(wrapper.get('[data-testid="detected-speaker"]').text()).toBe('Ana')
    expect(transcriptsApi.uploadTranscript).not.toHaveBeenCalled()

    vi.mocked(transcriptsApi.uploadTranscript).mockResolvedValueOnce({
      transcript: { ...summary, segments: [segment] },
      speakers: [{ name: 'Ana', label: 'P1' }],
    })
    await wrapper.get('[data-testid="confirm-upload"]').trigger('click')
    await flushPromises()
    expect(transcriptsApi.uploadTranscript).toHaveBeenCalledWith('p1', { filename: 'ana-interview.txt', text: 'Ana: I need speed\n' })
    expect(wrapper.get('[data-testid="speaker-label"]').text()).toContain('P1')

    const dup = Object.assign(new transcriptsApi.ApiError(409, 'This transcript is already uploaded.'), {
      existing: { id: 't1', title: 'ana-interview' },
    })
    vi.mocked(transcriptsApi.uploadTranscript).mockRejectedValueOnce(dup)
    wrapper.findComponent(FileDropzone).vm.$emit('files-selected', [file])
    await flushPromises()
    await wrapper.get('[data-testid="confirm-upload"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="duplicate-warning"]').text()).toContain('ana-interview')
    expect(wrapper.text()).not.toMatch(/upload anyway/i)
  })
})
