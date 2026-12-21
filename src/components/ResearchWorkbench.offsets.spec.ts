import { mount } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'
import ResearchWorkbench from './ResearchWorkbench.vue'

const text = 'slow search here, and slow search again'
const card = {
  id: 'card-1',
  description: 'Find answers quickly',
  averageImportance: 8,
  averageSatisfaction: 3,
  opportunityScore: 13,
  hasTension: false,
  speakerOutcomes: [],
  // Points at the second "slow search" only.
  evidence: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'slow search', startOffset: 22, endOffset: 33 }]
}

vi.mock('../stores/useResearchStore', () => ({
  useResearchStore: () => ({
    createManualCard: vi.fn(),
    currentProject: { jobCards: [card] }
  })
}))

describe('ResearchWorkbench - highlight by offsets', () => {
  it('marks the evidence range of its segment, not every occurrence of the text', async () => {
    const wrapper = mount(ResearchWorkbench, {
      props: { transcriptBlocks: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text }] }
    })
    await wrapper.findComponent({ name: 'JobCardsTable' }).vm.$emit('card-hover', 'card-1')

    const p = wrapper.find('.transcript-block p')
    const marks = p.findAll('mark.highlight-active')
    expect(marks).toHaveLength(1)
    expect(p.text()).toBe(text)
    expect(marks[0]!.element.previousSibling?.textContent).toBe("slow search here, and ")
  })
})
