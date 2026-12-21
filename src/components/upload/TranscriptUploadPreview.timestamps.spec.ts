import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TranscriptUploadPreview from './TranscriptUploadPreview.vue'

const text =
  '# Interview with Zed\nStatus: good tape\n\nInterviewer [00:00]:\nHow?\n\nMG [00:07]:\nTrello.\nAna: hi there\n'

function mountPreview() {
  return mount(TranscriptUploadPreview, { props: { filename: 'mg.txt', text } })
}

describe('TranscriptUploadPreview with timestamped speakers', () => {
  it('lists only the timestamped speakers', () => {
    const names = mountPreview().findAll('[data-testid="detected-speaker"]').map((n) => n.text())
    expect(names).toEqual(['Interviewer', 'MG'])
  })

  it('shows the metadata block marked as not stored', () => {
    const block = mountPreview().get('[data-testid="metadata-block"]').text()
    expect(block).toContain('Interview with Zed')
    expect(block).toContain('Status: good tape')
    expect(block).toMatch(/not stored/i)
  })

  it('lists a speaker-like line without a timestamp and says it is stored as written', () => {
    const item = mountPreview().get('[data-testid="untimestamped-speaker-line"]').text()
    expect(item).toContain('Ana: hi there')
    expect(mountPreview().get('[data-testid="untimestamped-speaker-warning"]').text()).toMatch(/as written/i)
  })

  it('shows no metadata block in a file without timestamps', () => {
    const wrapper = mount(TranscriptUploadPreview, { props: { filename: 'a.txt', text: 'Ana: hi\n' } })
    expect(wrapper.find('[data-testid="metadata-block"]').exists()).toBe(false)
  })
})
