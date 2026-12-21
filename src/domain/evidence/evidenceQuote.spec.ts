import { describe, it, expect } from 'vitest'
import { evidenceQuote } from './evidenceQuote'

const segment = { id: 'seg-1', text: 'slow search here, and slow search again' }
const base = { segmentId: 'seg-1', speakerId: 'Anna', startOffset: 22, endOffset: 33 }

describe('evidenceQuote', () => {
  it('returns the slice when it equals the cached text', () => {
    expect(evidenceQuote({ ...base, text: 'slow search' } as never, segment)).toBe('slow search')
  })

  it('returns the cached text when the slice differs from it', () => {
    expect(evidenceQuote({ ...base, text: 'cached copy' } as never, segment)).toBe('cached copy')
  })

  it('returns the cached text when there is no segment', () => {
    expect(evidenceQuote({ ...base, text: 'cached copy' } as never, undefined)).toBe('cached copy')
  })
})
