import { describe, it, expect } from 'vitest'
import { locateEvidence } from './locateEvidence'

const segments = [
  { id: 'seg-1', speakerId: 'Speaker_01', text: 'I spend two hours every morning checking status.' },
  { id: 'seg-2', speakerId: 'Speaker_02', text: 'Getting sign-off is the real bottleneck for us.' },
]

describe('locateEvidence', () => {
  it('places a quote in its segment so the offsets slice back to exactly the text', () => {
    const evidence = locateEvidence('real bottleneck', segments)

    expect(evidence).not.toBeNull()
    expect(evidence!.segmentId).toBe('seg-2')
    expect(evidence!.speakerId).toBe('Speaker_02')
    expect(segments[1]!.text.slice(evidence!.startOffset, evidence!.endOffset)).toBe(evidence!.text)
    expect(evidence!.text).toBe('real bottleneck')
  })

  it('rejects a quote the model invented', () => {
    expect(locateEvidence('We should buy a bigger monitor', segments)).toBeNull()
  })
})
