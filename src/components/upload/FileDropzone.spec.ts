import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FileDropzone from './FileDropzone.vue'

describe('FileDropzone', () => {
  it('accepts .txt only: the input accept list, and dropped files are filtered', async () => {
    const wrapper = mount(FileDropzone)
    expect(wrapper.find('input[type="file"]').attributes('accept')).toBe('.txt')

    const txt = new File(['Ana: hi'], 'ana.txt', { type: 'text/plain' })
    const mp3 = new File(['x'], 'ana.mp3', { type: 'audio/mpeg' })
    await wrapper.find('.dropzone').trigger('drop', { dataTransfer: { files: [mp3, txt] } })

    expect(wrapper.emitted('files-selected')).toEqual([[[txt]]])
  })
})
