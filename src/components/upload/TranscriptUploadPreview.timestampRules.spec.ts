import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TranscriptUploadPreview from './TranscriptUploadPreview.vue'
import { detectSpeakers } from '../../domain/transcript/speakerPrefix'

function mountPreview(text: string) {
  return mount(TranscriptUploadPreview, { props: { filename: 'a.txt', text } })
}

describe('TranscriptUploadPreview hint and speaker list', () => {
  it('drops the "What I need: speed" hint in a file with timestamped prefixes and keeps it in a plain file', () => {
    expect(mountPreview('Source: x\nMG [00:07]: hi\n').text()).not.toMatch(/What I need|words are lost/)
    expect(mountPreview('Ana: hi\n').text()).toMatch(/What I need: speed/)
  })

  it('lists the same speakers as the shared recognition for same-line and empty timestamped turns', () => {
    const text = 'Source: tape\n\nMG [00:07]: I use Trello.\nInterviewer [00:20]:\n'
    const listed = mountPreview(text).findAll('[data-testid="detected-speaker"]').map((n) => n.text())
    expect(listed).toEqual(['MG', 'Interviewer'])
    expect(listed).toEqual(detectSpeakers(text).map((s) => s.name))
  })
})
