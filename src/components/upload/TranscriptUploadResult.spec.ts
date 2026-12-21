import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TranscriptUploadResult from './TranscriptUploadResult.vue'

describe('TranscriptUploadResult', () => {
  it('shows each name with its label and says the list will not be shown again', () => {
    const wrapper = mount(TranscriptUploadResult, {
      props: { speakers: [{ name: 'Ana', label: 'P1' }, { name: 'Ben', label: 'P2' }] },
    })

    const rows = wrapper.findAll('[data-testid="speaker-label"]').map((r) => r.text())
    expect(rows[0]).toContain('Ana')
    expect(rows[0]).toContain('P1')
    expect(rows[1]).toContain('Ben')
    expect(rows[1]).toContain('P2')
    expect(wrapper.text()).toMatch(/will not be shown again/i)
  })
})
