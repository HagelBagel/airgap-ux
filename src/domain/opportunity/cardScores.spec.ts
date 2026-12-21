import { describe, it, expect } from 'vitest'
import { deriveCardScores } from './cardScores'
import type { SpeakerOutcome } from '../types'

const o = (speakerId: string, importance: number, satisfaction: number): SpeakerOutcome =>
  ({ speakerId, description: 'd', importance, satisfaction, opportunityScore: 0, evidence: [] })

describe('deriveCardScores', () => {
  it('averages the ratings, scores them and flags tension', () => {
    const r = deriveCardScores({ speakerOutcomes: [o('P1', 8, 2), o('P2', 6, 8)] })
    expect(r).toEqual({ averageImportance: 7, averageSatisfaction: 5, opportunityScore: 9, hasTension: true })
  })

  it('lets an override win for that field only', () => {
    const r = deriveCardScores({ speakerOutcomes: [o('P1', 8, 2)], satisfactionOverride: 6 })
    expect(r.averageImportance).toBe(8)
    expect(r.averageSatisfaction).toBe(6)
    expect(r.opportunityScore).toBe(10)
  })
})
