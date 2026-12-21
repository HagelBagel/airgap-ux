import { describe, it, expect } from 'vitest'
import { MOCK_JOB_CARDS, MOCK_SEGMENTS } from './mockData'

describe('mock data evidence', () => {
  it('points every evidence item at a real segment, with offsets that slice back to its text', () => {
    const all = MOCK_JOB_CARDS.flatMap(card => [
      ...card.evidence,
      ...card.speakerOutcomes.flatMap(o => o.evidence),
    ])
    expect(all.length).toBeGreaterThan(0)

    for (const ev of all) {
      expect(typeof ev.segmentId).toBe('string')
      const segment = MOCK_SEGMENTS.find(s => s.id === ev.segmentId)
      expect(segment, `segment for "${ev.text}"`).toBeDefined()
      expect(segment!.text.slice(ev.startOffset, ev.endOffset)).toBe(ev.text)
    }
  })
})
