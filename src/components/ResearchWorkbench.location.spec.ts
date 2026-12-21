import { flushPromises, mount } from '@vue/test-utils'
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

// The menu may legitimately not open when no card can be made, so the click is optional.
async function createCardFromSelection(select: (_paragraphs: HTMLElement[]) => void, keyup: Record<string, unknown> = { key: 'ArrowRight', shiftKey: true }) {
  const wrapper = mount(ResearchWorkbench, { props: { transcriptBlocks: blocks }, attachTo: document.body })
  const paragraphs = wrapper.findAll('.transcript-block p').map(p => p.element as HTMLElement)
  select(paragraphs)
  await wrapper.find('.transcript-block p').trigger('keyup', keyup)
  const button = wrapper.find('.floating-menu button')
  if (button.exists()) await button.trigger('click')
  await flushPromises()
  return wrapper
}

function selectRange(startNode: Node, startOffset: number, endNode: Node, endOffset: number) {
  const range = document.createRange()
  range.setStart(startNode, startOffset)
  range.setEnd(endNode, endOffset)
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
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

  it('makes a card for the whole focused block on Ctrl+A, with a location', async () => {
    await createCardFromSelection(() => {
      window.getSelection()!.selectAllChildren(document.body)
    }, { key: 'a', ctrlKey: true })

    expect(mockCreateManualCard).toHaveBeenCalledTimes(1)
    expect(mockCreateManualCard).toHaveBeenCalledWith('First block here', 'Speaker 1', { segmentId: 'seg-1', startOffset: 0, endOffset: 16 })
  })

  it('makes a card for the first block when the range ends at offset 0 of the next block (triple-click)', async () => {
    await createCardFromSelection(([first, second]) => {
      selectRange(textNode(first!), 0, textNode(second!), 0)
    })

    expect(mockCreateManualCard).toHaveBeenCalledTimes(1)
    expect(mockCreateManualCard).toHaveBeenCalledWith('First block here', 'Speaker 1', { segmentId: 'seg-1', startOffset: 0, endOffset: 16 })
  })

  it('clips a selection that starts outside the block to the text it covers in the block', async () => {
    await createCardFromSelection(([first]) => {
      selectRange(document.body, 0, textNode(first!), 5) // "First"
    })

    expect(mockCreateManualCard).toHaveBeenCalledWith('First', 'Speaker 1', { segmentId: 'seg-1', startOffset: 0, endOffset: 5 })
  })

  it('makes no card and announces nothing for a selection that really spans two blocks', async () => {
    const wrapper = await createCardFromSelection(([first, second]) => {
      selectRange(textNode(first!), 6, textNode(second!), 6)
    })

    expect(mockCreateManualCard).not.toHaveBeenCalled()
    expect(wrapper.find('[aria-live]').text()).toBe('')
  })
})
