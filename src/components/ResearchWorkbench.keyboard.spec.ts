import { mount } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ResearchWorkbench from './ResearchWorkbench.vue'

const mockCreateManualCard = vi.fn()
vi.mock('../stores/useResearchStore', () => ({
  useResearchStore: () => ({ createManualCard: mockCreateManualCard, currentProject: { jobCards: [] } })
}))

const mockGetSelection = vi.fn()
Object.defineProperty(window, 'getSelection', { value: mockGetSelection, writable: true })

const blocks = [{ speakerId: 'Speaker 1', text: 'Test content' }]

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
      removeAllRanges: vi.fn()
    })
  })

  afterEach(() => {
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

    expect(mockCreateManualCard).toHaveBeenCalledWith('selected text', 'Speaker 1')
    expect(wrapper.find('.floating-menu').exists()).toBe(false)
  })
})
