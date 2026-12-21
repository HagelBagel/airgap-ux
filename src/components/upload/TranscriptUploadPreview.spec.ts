import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TranscriptUploadPreview from './TranscriptUploadPreview.vue'

const text = 'Ana: I need speed\nBen: ok\nCara:\n'

function mountPreview(props: { filename?: string; text?: string } = {}) {
  return mount(TranscriptUploadPreview, { props: { filename: 'ana.txt', text, ...props } })
}

describe('TranscriptUploadPreview', () => {
  it('lists every speaker the server will replace, including one whose only line is "Cara:"', () => {
    const wrapper = mountPreview()

    expect(wrapper.findAll('[data-testid="detected-speaker"]').map((n) => n.text())).toEqual(['Ana', 'Ben', 'Cara'])
  })

  it('lists a line like "What I need: speed" as a speaker, because the server replaces it', () => {
    const wrapper = mountPreview({ text: 'What I need: speed\n' })

    expect(wrapper.find('[data-testid="detected-speaker"]').text()).toBe('What I need')
  })

  it('warns that names in the text, file name and title, and unrecognised prefix formats, are stored as written', () => {
    const warning = mountPreview().get('[data-testid="stored-as-written-warning"]').text()

    expect(warning).toMatch(/file name/i)
    expect(warning).toMatch(/title/i)
    expect(warning).toContain('[00:01] Ana:')
    expect(warning).toContain('Ana (Acme):')
    expect(warning).toMatch(/as written/i)
  })

  it('emits confirm or cancel from its buttons and sends nothing itself', async () => {
    const wrapper = mountPreview()

    await wrapper.get('[data-testid="confirm-upload"]').trigger('click')
    await wrapper.get('[data-testid="cancel-upload"]').trigger('click')

    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})
