import { describe, it, expect } from 'vitest'
import { locateEvidence } from './locateEvidence'

const segments = [
  { id: 'seg-1', speakerId: 'Speaker_01', text: 'I spend two hours every morning checking status.' },
  { id: 'seg-2', speakerId: 'Speaker_02', text: 'it is slow. Honestly it is slow and the Real Bottleneck remains.' },
  { id: 'seg-3', speakerId: 'Speaker_01', text: 'İ said the Real Bottleneck is approvals.' },
]

describe('locateEvidence - match kind', () => {
  it('marks a verbatim quote as exact', () => {
    expect(locateEvidence('two hours every morning', segments)).toMatchObject({ match: 'exact' })
  })

  it('marks a case-insensitive match as exact', () => {
    const ev = locateEvidence('real bottleneck remains', segments)
    expect(ev).toMatchObject({ segmentId: 'seg-2', match: 'exact' })
    expect(segments[1]!.text.slice(ev!.startOffset, ev!.endOffset)).toBe(ev!.text)
  })

  it('marks the word-overlap fallback as approximate', () => {
    const ev = locateEvidence('checking status every morning two hours', segments)
    expect(ev).toMatchObject({ segmentId: 'seg-1', match: 'approximate' })
  })

  it('uses the first occurrence when the quote appears twice in a segment', () => {
    const ev = locateEvidence('it is slow', segments)
    expect(ev).toMatchObject({ segmentId: 'seg-2', startOffset: 0 })
  })

  it('keeps the offsets correct when lower-casing changes the length of the segment text', () => {
    const ev = locateEvidence('real bottleneck', [segments[2]!])
    expect(ev).not.toBeNull()
    expect(ev!.match).toBe('exact')
    expect(segments[2]!.text.slice(ev!.startOffset, ev!.endOffset)).toBe('Real Bottleneck')
    expect(ev!.text).toBe('Real Bottleneck')
  })
})
