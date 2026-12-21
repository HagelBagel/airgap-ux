import { describe, expect, it } from 'vitest'
import { parseTranscriptWithOffsets } from './parsePlainTextTranscript'
import { detectSpeakers, matchSpeakerPrefix, replaceSpeakerPrefixes } from './speakerPrefix'

const BLOCK = '# Interview with MG — cleaned transcript\nStatus: source is good tape\nSource: MG full.wav. Speakers: Interviewer and MG.\n\n'
const TURNS = 'Interviewer [00:00]:\nHow do you plan?\n\nMG [00:07]:\nI use Trello. One thing: it is slow\n'
const TEXT = BLOCK + TURNS

describe('timestamped speaker prefixes', () => {
  it('recognises m:ss, mm:ss and h:mm:ss prefixes and names the part before the bracket', () => {
    expect(matchSpeakerPrefix('MG [0:07]:')).toMatchObject({ name: 'MG' })
    expect(matchSpeakerPrefix('MG [00:07]: hi')).toMatchObject({ name: 'MG' })
    expect(matchSpeakerPrefix('MG [1:02:03]:')).toMatchObject({ name: 'MG' })
  })

  it('counts only timestamped prefixes as speakers in a file that has one', () => {
    expect(detectSpeakers(TEXT).map((s) => s.name)).toEqual(['Interviewer', 'MG'])
  })

  it('keeps today\'s speakers and segments in a file without timestamped prefixes', () => {
    const plain = 'Status: ok\nAna: hi\nBen: yo\n'
    expect(detectSpeakers(plain).map((s) => s.name)).toEqual(['Status', 'Ana', 'Ben'])
    expect(parseTranscriptWithOffsets(plain).map((s) => [s.speaker, s.text])).toEqual([
      ['Status', 'ok'],
      ['Ana', 'hi'],
      ['Ben', 'yo'],
    ])
  })

  it('replaces the name, keeps the timestamp and drops the metadata block', () => {
    const stored = replaceSpeakerPrefixes(TEXT, (name) => (name === 'Interviewer' ? 'P1' : 'P2'))
    expect(stored).toBe('P1 [00:00]:\nHow do you plan?\n\nP2 [00:07]:\nI use Trello. One thing: it is slow\n')
    expect(stored).not.toMatch(/Status|Source|Interview with/)
  })

  it('parses the stored text into segments without name or timestamp, with offsets into it', () => {
    const stored = 'P1 [00:00]:\nHow do you plan?\n\nP2 [00:07]:\nI use Trello.\n'
    const segments = parseTranscriptWithOffsets(stored)
    expect(segments.map((s) => [s.speaker, s.text])).toEqual([
      ['P1', 'How do you plan?'],
      ['P2', 'I use Trello.'],
    ])
    for (const s of segments) expect(stored.slice(s.startChar, s.endChar)).toBe(s.text)
  })
})
