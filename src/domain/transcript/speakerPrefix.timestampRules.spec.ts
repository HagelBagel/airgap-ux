import { describe, expect, it } from 'vitest'
import { parseTranscriptWithOffsets } from './parsePlainTextTranscript'
import { detectSpeakers, matchSpeakerPrefix, replaceSpeakerPrefixes } from './speakerPrefix'

describe('timestamp shape', () => {
  it('does not accept a timestamp with minutes or seconds above 59, or three-digit minutes', () => {
    expect(matchSpeakerPrefix('MG [123:45]:')).toBeNull()
    expect(matchSpeakerPrefix('MG [0:99]:')).toBeNull()
    expect(matchSpeakerPrefix('MG [1:60:00]:')).toBeNull()
    expect(matchSpeakerPrefix('MG [59:59]:')).toMatchObject({ name: 'MG' })
  })
})

describe('timestamped prefix with text on the same line or no text', () => {
  const text = 'Source: tape\n\nMG [00:07]: I use Trello.\nIt is fine.\nInterviewer [00:20]:\nBen [00:30]: ok\n'

  it('keeps the same-line text as the segment and keeps an empty turn out of the segments', () => {
    const stored = replaceSpeakerPrefixes(text, (n) => ({ MG: 'P1', Interviewer: 'P2', Ben: 'P3' })[n]!)
    expect(stored).toBe('P1 [00:07]: I use Trello.\nIt is fine.\nP2 [00:20]:\nP3 [00:30]: ok\n')
    const segments = parseTranscriptWithOffsets(stored)
    expect(segments.map((s) => [s.speaker, s.text])).toEqual([
      ['P1', 'I use Trello. It is fine.'],
      ['P3', 'ok'],
    ])
    for (const s of segments) expect(stored.slice(s.startChar, s.endChar).startsWith(s.text.split(' ')[0]!)).toBe(true)
  })

  it('still counts a speaker whose only line is a timestamped prefix', () => {
    expect(detectSpeakers(text).map((s) => s.name)).toEqual(['MG', 'Interviewer', 'Ben'])
  })
})
