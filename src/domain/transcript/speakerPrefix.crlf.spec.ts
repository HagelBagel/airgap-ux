import { describe, expect, it } from 'vitest'
import { parseTranscriptWithOffsets } from './parsePlainTextTranscript'
import { replaceSpeakerPrefixes } from './speakerPrefix'

const TEXT = '# Title\nStatus: ok\n\nInterviewer [00:00]:\nHow do you plan?\n\nMG [00:07]:\nI use Trello.\n'

describe('timestamped speaker prefixes with CRLF line endings', () => {
  it('keeps offsets into the stored text and drops the metadata block', () => {
    const stored = replaceSpeakerPrefixes(TEXT.replace(/\n/g, '\r\n'), (name) => (name === 'Interviewer' ? 'P1' : 'P2'))
    expect(stored.startsWith('P1 [00:00]:\r\nHow')).toBe(true)
    expect(stored).not.toMatch(/Title|Status/)
    const segments = parseTranscriptWithOffsets(stored)
    expect(segments.map((s) => s.speaker)).toEqual(['P1', 'P2'])
    for (const s of segments) expect(stored.slice(s.startChar, s.endChar)).toBe(s.text)
  })
})
