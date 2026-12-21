import { mount } from '@vue/test-utils'
import { describe, it, expect, vi, afterEach } from 'vitest'
import ResearchWorkbench from './ResearchWorkbench.vue'

const mockCreateManualCard = vi.fn()
vi.mock('../stores/useResearchStore', () => ({
  useResearchStore: () => ({ createManualCard: mockCreateManualCard, currentProject: { jobCards: [] } })
}))

// jsdom has no layout, so Range has no getBoundingClientRect
const original = Range.prototype.getBoundingClientRect as (() => DOMRect) | undefined
Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0)

const blocks = [
  { segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'First block here' },
  { segmentId: 'seg-2', speakerId: 'Speaker 2', text: 'Second block here' },
]

afterEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  window.getSelection()?.removeAllRanges()
  void original
})

function textNode(p: HTMLElement): Text {
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode() as Text
  while (node && !node.data.includes('block')) node = walker.nextNode() as Text
  return node
}

async function createCardFromSelection(select: (_paragraphs: HTMLElement[]) => void) {
  const wrapper = mount(ResearchWorkbench, { props: { transcriptBlocks: blocks }, attachTo: document.body })
  const paragraphs = wrapper.findAll('.transcript-block p').map(p => p.element as HTMLElement)
  select(paragraphs)
  await wrapper.find('.transcript-block p').trigger('keyup', { key: 'ArrowRight', shiftKey: true })
  await wrapper.find('.floating-menu button').trigger('click')
}

describe('ResearchWorkbench - card location', () => {
  it('passes the segment id and the offsets of the selection within that segment', async () => {
    await createCardFromSelection(([first]) => {
      const node = textNode(first!)
      const range = document.createRange()
      range.setStart(node, 6)
      range.setEnd(node, 11) // "block"
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
    })

    expect(mockCreateManualCard).toHaveBeenCalledWith('block', 'Speaker 1', { segmentId: 'seg-1', startOffset: 6, endOffset: 11 })
  })

  it('passes no location for a selection across blocks', async () => {
    await createCardFromSelection(([first, second]) => {
      const range = document.createRange()
      range.setStart(textNode(first!), 6)
      range.setEnd(textNode(second!), 6)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
    })

    // Either no card is requested at all, or it is requested without a location.
    for (const call of mockCreateManualCard.mock.calls) expect(call[2]).toBeUndefined()
  })
})
