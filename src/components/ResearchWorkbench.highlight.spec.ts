import { mount } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'
import ResearchWorkbench from './ResearchWorkbench.vue'

const card = {
  id: 'card-1',
  description: 'Find answers quickly',
  averageImportance: 8,
  averageSatisfaction: 3,
  opportunityScore: 13,
  hasTension: false,
  speakerOutcomes: [],
  evidence: [] as Array<{ segmentId: string, speakerId: string, text: string, startOffset: number, endOffset: number }>
}

vi.mock('../stores/useResearchStore', () => ({
  useResearchStore: () => ({
    createManualCard: vi.fn(),
    currentProject: { jobCards: [card] }
  })
}))

// The card's evidence points at the "slow search" in each text that has one, by segment id and offsets
async function mountWithActiveCard(texts: string[]) {
  card.evidence = texts.flatMap((text, i) => {
    const start = text.toLowerCase().indexOf('slow search')
    return start === -1 ? [] : [{ segmentId: `seg-${i + 1}`, speakerId: 'Speaker 1', text: text.slice(start, start + 11), startOffset: start, endOffset: start + 11 }]
  })
  const wrapper = mount(ResearchWorkbench, {
    props: { transcriptBlocks: texts.map((text, i) => ({ segmentId: `seg-${i + 1}`, speakerId: 'Speaker 1', text })) }
  })
  await wrapper.findComponent({ name: 'JobCardsTable' }).vm.$emit('card-hover', 'card-1')
  return wrapper
}

describe('ResearchWorkbench - highlighting without v-html', () => {
  it('renders markup in a transcript as literal text and adds no element', async () => {
    const wrapper = await mountWithActiveCard(['<img src=x onerror=alert(1)> slow search'])
    const paragraph = wrapper.find('.transcript-block p')

    expect(paragraph.find('img').exists()).toBe(false)
    expect(paragraph.text()).toContain('<img src=x onerror=alert(1)>')
  })

  it('renders markup as literal text when no card is active', () => {
    const wrapper = mount(ResearchWorkbench, {
      props: { transcriptBlocks: [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: '<img src=x onerror=alert(1)>' }] }
    })

    expect(wrapper.find('.transcript-block p img').exists()).toBe(false)
    expect(wrapper.find('.transcript-block p').text()).toBe('<img src=x onerror=alert(1)>')
  })

  it('wraps the active card evidence in mark and leaves other text plain', async () => {
    const wrapper = await mountWithActiveCard(['The Slow Search is annoying', 'Nothing relevant here'])
    const blocks = wrapper.findAll('.transcript-block p')

    const marks = blocks[0].findAll('mark.highlight-active')
    expect(marks).toHaveLength(1)
    expect(marks[0].text()).toBe('Slow Search')
    expect(blocks[0].text()).toBe('The Slow Search is annoying')
    expect(blocks[1].find('mark').exists()).toBe(false)
  })
})
