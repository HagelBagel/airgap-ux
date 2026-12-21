import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import JobCard from './JobCard.vue'
import type { JobCard as JobCardType } from '../../domain/types'

// Mock only necessary side-effect triggers
const mockUpdateCardScore = vi.fn()
vi.mock('../../stores/useResearchStore', () => ({
  useResearchStore: () => ({ updateCardScore: mockUpdateCardScore })
}))

// No component mocking - testing real tree to catch integration errors

describe('JobCard - Critical Logic', () => {
  let mockCard: JobCardType

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    
    mockCard = {
      id: 'test-card-1',
      description: 'Test job card description',
      averageImportance: 7,
      averageSatisfaction: 4,
      opportunityScore: 10,
      hasTension: true,
      evidence: [
        {
          segmentId: 'seg-1',
          speakerId: 'speaker-1',
          startOffset: 0,
          endOffset: 26,
          match: 'exact',
          text: 'This is important evidence',
          startTime: 10,
          endTime: 15
        }
      ],
      speakerOutcomes: []
    }
  })

  it('calculates opportunity score correctly on input change', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard } })
    const importanceSlider = wrapper.find('#importance-test-card-1')
    await importanceSlider.setValue(9)

    // Check outcome, not class name
    expect(wrapper.find('.job-card__score-value').text()).toBe('14')
  })

  it('calls store with debounced score updates', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard } })
    const importanceSlider = wrapper.find('#importance-test-card-1')
    await importanceSlider.setValue(8)
    
    vi.advanceTimersByTime(300) // Match debounce config
    expect(mockUpdateCardScore).toHaveBeenCalledWith(mockCard.id, { importance: 8 })
    expect(mockUpdateCardScore.mock.calls[0]![1]).not.toHaveProperty('satisfaction')
  })

  it('emits selection-change with correct payload', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard, isSelected: false } })
    const checkbox = wrapper.find('#select-test-card-1')
    await checkbox.setValue(true)
    
    expect(wrapper.emitted('selection-change')?.[0]).toEqual([mockCard.id, true])
  })

  it('emits card-hover events with correct ID', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard } })
    
    await wrapper.find('.job-card').trigger('mouseenter')
    expect(wrapper.emitted('card-hover')?.[0]).toEqual([mockCard.id])
    
    await wrapper.find('.job-card').trigger('mouseleave')
    expect(wrapper.emitted('card-hover')?.[1]).toEqual([null])
  })

  it('emits card-click with correct ID', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard } })
    await wrapper.find('.job-card').trigger('click')
    
    expect(wrapper.emitted('card-click')?.[0]).toEqual([mockCard.id])
  })

  it('shows new averages when the card changes from outside', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard } })
    await wrapper.setProps({
      card: { ...mockCard, averageImportance: 9, averageSatisfaction: 2, opportunityScore: 16 },
    })

    expect((wrapper.find('#importance-test-card-1').element as HTMLInputElement).value).toBe('9')
    expect((wrapper.find('#satisfaction-test-card-1').element as HTMLInputElement).value).toBe('2')
    expect(wrapper.find('.job-card__score-value').text()).toBe('16')
  })

  it('shows new averages when the same card object is changed in place', async () => {
    const card = reactive(mockCard)
    const wrapper = mount(JobCard, { props: { card } })
    card.averageImportance = 9
    card.averageSatisfaction = 2
    card.opportunityScore = 16
    await nextTick()

    expect((wrapper.find('#importance-test-card-1').element as HTMLInputElement).value).toBe('9')
    expect((wrapper.find('#satisfaction-test-card-1').element as HTMLInputElement).value).toBe('2')
    expect(wrapper.find('.job-card__score-value').text()).toBe('16')
  })

  it('cancels a pending debounced update on unmount', async () => {
    const wrapper = mount(JobCard, { props: { card: mockCard } })
    await wrapper.find('#importance-test-card-1').setValue(8)
    wrapper.unmount()
    vi.advanceTimersByTime(300)

    expect(mockUpdateCardScore).not.toHaveBeenCalled()
  })

  it('sends only the moved slider even if the other changed from outside meanwhile', async () => {
    const card = reactive(mockCard)
    const wrapper = mount(JobCard, { props: { card } })
    await wrapper.find('#importance-test-card-1').setValue(8)
    card.averageSatisfaction = 2
    await nextTick()
    vi.advanceTimersByTime(300)

    expect(mockUpdateCardScore).toHaveBeenCalledTimes(1)
    expect(mockUpdateCardScore.mock.calls[0]![1]).toEqual({ importance: 8 })
  })

  it('resyncs the untouched slider after a send that leaves the props unchanged', async () => {
    const card = reactive(mockCard)
    const wrapper = mount(JobCard, { props: { card } })
    const importance = wrapper.find('#importance-test-card-1')
    await importance.setValue(8)
    await importance.setValue(7)
    card.averageSatisfaction = 2
    await nextTick()
    vi.advanceTimersByTime(300)
    await nextTick()

    expect((wrapper.find('#satisfaction-test-card-1').element as HTMLInputElement).value).toBe('2')
    expect(wrapper.find('.job-card__score-value').text()).toBe('12')
  })
})
