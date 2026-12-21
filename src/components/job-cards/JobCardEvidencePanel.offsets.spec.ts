import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import JobCardEvidencePanel from './JobCardEvidencePanel.vue'

const segments = [{ id: 'seg-1', text: 'slow search here, and slow search again' }]
const evidence = [{ segmentId: 'seg-1', speakerId: 'Anna', text: 'slow search', startOffset: 22, endOffset: 33, match: 'exact' }]

async function open(props: Record<string, unknown>) {
  const wrapper = mount(JobCardEvidencePanel, { props: props as never })
  await wrapper.find('.evidence-panel__toggle').trigger('click')
  return wrapper
}

describe('JobCardEvidencePanel - offsets', () => {
  it('reads the quote from the segment by its offsets', async () => {
    const wrapper = await open({ evidence, segments })

    expect(wrapper.find('.evidence-panel__quote').text()).toBe('"slow search"')
  })

  it('falls back to the cached text when the segment is not available', async () => {
    const wrapper = await open({ evidence, segments: [] })

    expect(wrapper.find('.evidence-panel__quote').text()).toBe('"slow search"')
  })
})
