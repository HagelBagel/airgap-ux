import { flushPromises, mount } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ResearchWorkbench from './ResearchWorkbench.vue'

const mockCreateManualCard = vi.fn()
vi.mock('../stores/useResearchStore', () => ({
  useResearchStore: () => ({ createManualCard: mockCreateManualCard, currentProject: { jobCards: [] } })
}))

const realGetSelection = window.getSelection.bind(window)
const mockGetSelection = vi.fn()
Object.defineProperty(window, 'getSelection', { value: mockGetSelection, writable: true })

const originalRangeRect = Range.prototype.getBoundingClientRect as (() => DOMRect) | undefined
let restoreRange = false

const blocks = [{ segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'selected text' }]

// Opens the menu with keyboard events only: no mouse events are fired.
async function openWithKeyboard() {
  const wrapper = mount(ResearchWorkbench, { props: { transcriptBlocks: blocks }, attachTo: document.body })
  await wrapper.find('.transcript-block p').trigger('keyup', { key: 'ArrowRight', shiftKey: true })
  return wrapper
}

describe('ResearchWorkbench - create a job card from the keyboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSelection.mockReturnValue({
      isCollapsed: false,
      toString: () => 'selected text',
      // A real range over the paragraph, as the browser gives for a selection inside it
      rangeCount: 1,
      getRangeAt: () => {
        const range = document.createRange()
        range.selectNodeContents(document.querySelector('.transcript-block p')!)
        // jsdom has no layout
        range.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0)
        return range
      },
      removeAllRanges: vi.fn()
    })
  })

  afterEach(() => {
    if (restoreRange) {
      if (originalRangeRect) Range.prototype.getBoundingClientRect = originalRangeRect
      else delete (Range.prototype as Partial<Range>).getBoundingClientRect
      restoreRange = false
    }
    mockGetSelection.mockReset()
    document.body.innerHTML = ''
  })

  it('shows the Create Card menu after a keyboard selection, without mouse events', async () => {
    const wrapper = await openWithKeyboard()

    expect(wrapper.find('.floating-menu').exists()).toBe(true)
    expect(wrapper.find('.floating-menu button').text()).toBe('Create Card')
  })

  it('closes the menu on Esc and returns focus to the transcript', async () => {
    const wrapper = await openWithKeyboard()

    await wrapper.find('.floating-menu').trigger('keydown', { key: 'Escape' })

    expect(wrapper.find('.floating-menu').exists()).toBe(false)
    expect(wrapper.find('.transcript-container').element.contains(document.activeElement)).toBe(true)
  })

  it('gives the menu an accessible name and announces the created card', async () => {
    const wrapper = await openWithKeyboard()
    const menu = wrapper.find('.floating-menu')

    expect(menu.attributes('role')).toBeTruthy()
    expect(menu.attributes('aria-label')).toBeTruthy()

    await wrapper.find('.floating-menu button').trigger('click')

    expect(wrapper.find('[aria-live]').text()).not.toBe('')
  })

  it('creates a card from the keyboard-opened menu', async () => {
    const wrapper = await openWithKeyboard()

    await wrapper.find('.floating-menu button').trigger('click')

    expect(mockCreateManualCard).toHaveBeenCalledWith('selected text', 'Speaker 1', { segmentId: 'seg-1', startOffset: 0, endOffset: 13 })
    expect(wrapper.find('.floating-menu').exists()).toBe(false)
  })

  it('does not reopen the menu or steal focus on a later keyup with the same selection after Esc', async () => {
    const wrapper = await openWithKeyboard()
    await wrapper.find('.floating-menu').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    const paragraph = wrapper.find('.transcript-block p')
    ;(paragraph.element as HTMLElement).focus()

    await paragraph.trigger('keyup', { key: 'Shift' })
    await flushPromises()

    expect(wrapper.find('.floating-menu').exists()).toBe(false)
    expect(document.activeElement).toBe(paragraph.element)
  })

  it('changes the live region text for each of two consecutive card creations', async () => {
    const wrapper = await openWithKeyboard()
    const region = wrapper.find('[aria-live]').element
    const records: MutationRecord[] = []
    const observer = new MutationObserver((r) => records.push(...r))
    observer.observe(region, { childList: true, characterData: true, subtree: true })

    await wrapper.find('.floating-menu button').trigger('click')
    await flushPromises()
    records.length = 0

    await wrapper.find('.transcript-block p').trigger('keyup', { key: 'ArrowRight', shiftKey: true })
    await flushPromises()
    await wrapper.find('.floating-menu button').trigger('click')
    await flushPromises()

    expect(records.length).toBeGreaterThan(0)
    expect(region.textContent?.trim()).not.toBe('')
    observer.disconnect()
  })

  it('limits the card text to the paragraph when the selection extends beyond it', async () => {
    mockGetSelection.mockImplementation(realGetSelection)
    // jsdom has no layout, so Range has no getBoundingClientRect
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0)
    restoreRange = true
    const wrapper = mount(ResearchWorkbench, {
      props: {
        transcriptBlocks: [
          { segmentId: 'seg-1', speakerId: 'Speaker 1', text: 'First block' },
          { segmentId: 'seg-2', speakerId: 'Speaker 2', text: 'Second block' }
        ]
      },
      attachTo: document.body
    })
    window.getSelection()?.selectAllChildren(document.body)

    await wrapper.find('.transcript-block p').trigger('keyup', { key: 'a', ctrlKey: true })
    await wrapper.find('.floating-menu button').trigger('click')

    expect(mockCreateManualCard).toHaveBeenCalledWith('First block', 'Speaker 1', { segmentId: 'seg-1', startOffset: 0, endOffset: 11 })
  })
})
