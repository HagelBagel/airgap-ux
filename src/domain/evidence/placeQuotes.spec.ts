import { describe, it, expect } from 'vitest'
import { placeQuotes } from './placeQuotes'

// The turn of Speaker_01: only their own segments are passed in.
const turn = [
  { id: 'seg-1', speakerId: 'Speaker_01', text: 'Approvals take days. Approvals take days, every time.' },
  { id: 'seg-3', speakerId: 'Speaker_01', text: 'The project just stalls after that.' },
]

describe('placeQuotes', () => {
  it('places each quote in the turn and drops quotes it cannot place', () => {
    const result = placeQuotes(['The project just stalls', 'We need a bigger monitor'], turn)

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ segmentId: 'seg-3', speakerId: 'Speaker_01', text: 'The project just stalls', match: 'exact' })
  })

  it('does not place a quote that is only in another speaker\'s segment', () => {
    // What Speaker_02 said in seg-2 is not in Speaker_01's turn.
    const result = placeQuotes(['I check four different tools manually'], turn)

    expect(result).toEqual([])
  })

  it('places a quote that appears twice at its first occurrence', () => {
    const [ev] = placeQuotes(['Approvals take days'], turn)

    expect(ev).toMatchObject({ segmentId: 'seg-1', startOffset: 0, endOffset: 19 })
  })
})
