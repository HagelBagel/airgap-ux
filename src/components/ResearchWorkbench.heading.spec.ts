import { mount } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'
import { afterEach } from 'vitest'
import ResearchWorkbench from './ResearchWorkbench.vue'

const makeCard = (id: string) => ({
  id,
  description: `Outcome ${id}`,
  averageImportance: 8,
  averageSatisfaction: 3,
  opportunityScore: 13,
  hasTension: false,
  speakerOutcomes: [],
  evidence: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'slow search', startOffset: 0, endOffset: 11 }]
})

vi.mock('../stores/useResearchStore', () => ({
  useResearchStore: () => ({
    createManualCard: vi.fn(),
    currentProject: { jobCards: [makeCard('a'), makeCard('b')] }
  })
}))

describe('ResearchWorkbench - results heading', () => {
  // The dashboard page owns the only <h1> (the project name), so the results heading is the next level down.
  it('has a level-2 "Desired Outcomes" heading above the results', () => {
    const wrapper = mount(ResearchWorkbench, {
      props: { transcriptBlocks: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'slow search' }] }
    })

    const headings = wrapper.findAll('h1, h2, h3, h4, h5, h6')
    expect(headings.map((h) => [h.element.tagName, h.text()])).toEqual([['H2', 'Desired Outcomes']])
  })

  it('shows the outcome count next to the heading', () => {
    const wrapper = mount(ResearchWorkbench, {
      props: { transcriptBlocks: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'slow search' }] }
    })

    expect(wrapper.text()).toContain('2 outcomes')
  })

  // Restore the file's normal two-card mock, so the doMock in the singular test does not leak into later tests.
  afterEach(() => {
    vi.resetModules()
    vi.doMock('../stores/useResearchStore', () => ({
      useResearchStore: () => ({
        createManualCard: vi.fn(),
        currentProject: { jobCards: [makeCard('a'), makeCard('b')] }
      })
    }))
  })

  it('uses the singular "1 outcome" when there is exactly one job card', async () => {
    vi.resetModules()
    vi.doMock('../stores/useResearchStore', () => ({
      useResearchStore: () => ({
        createManualCard: vi.fn(),
        currentProject: { jobCards: [makeCard('a')] }
      })
    }))
    const { default: Workbench } = await import('./ResearchWorkbench.vue')

    const wrapper = mount(Workbench, {
      props: { transcriptBlocks: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'slow search' }] }
    })

    expect(wrapper.text()).toContain('1 outcome')
    expect(wrapper.text()).not.toContain('1 outcomes')
  })
})
