import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import JobCardEvidencePanel from './JobCardEvidencePanel.vue'

const segments = [{ id: 'seg-1', text: 'slow search here, and slow search again' }]

describe('JobCardEvidencePanel - cached text', () => {
  it('shows the cached text when the slice of the segment differs from it', async () => {
    const evidence = [{ segmentId: 'seg-1', speakerId: 'Anna', text: 'something else', startOffset: 22, endOffset: 33, match: 'exact' }]
    const wrapper = mount(JobCardEvidencePanel, { props: { evidence, segments } as never })
    await wrapper.find('.evidence-panel__toggle').trigger('click')

    expect(wrapper.find('.evidence-panel__quote').text()).toBe('"something else"')
  })
})
