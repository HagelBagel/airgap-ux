import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FileDropzone from './FileDropzone.vue'

describe('FileDropzone text', () => {
  it('P3: names .txt and no audio or video formats', () => {
    const text = mount(FileDropzone).text()

    expect(text).toMatch(/\.?txt/i)
    expect(text).not.toMatch(/mp4|mov|wav|mp3|m4a|webm|audio|video/i)
  })
})
