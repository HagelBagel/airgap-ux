import { describe, expect, it } from 'vitest'
import { parseTranscriptWithOffsets } from './parsePlainTextTranscript'
import { detectSpeakers, matchSpeakerPrefix, replaceSpeakerPrefixes, speakerKey } from './speakerPrefix'

describe('speakerPrefix', () => {
  it('recognises a prefix after leading whitespace and reports its offsets', () => {
    expect(matchSpeakerPrefix('  Ana :  hi')).toEqual({ name: 'Ana', start: 2, end: 7 })
    expect(matchSpeakerPrefix('[00:01] Ana: hi')).toBeNull()
    expect(matchSpeakerPrefix('N'.repeat(41) + ': hi')).toBeNull()
  })

  it('detects speakers once, in order, including a prefix-only speaker', () => {
    expect(detectSpeakers('Ana: hi\nBen: yo\nANA : again\nCleo:')).toEqual([
      { name: 'Ana', key: 'ana' },
      { name: 'Ben', key: 'ben' },
      { name: 'Cleo', key: 'cleo' },
    ])
    expect(speakerKey(' ANA ')).toBe('ana')
  })

  it('replaces prefixes only and keeps line endings and other text', () => {
    const text = 'Intro: x\r\n  Ana : hi: there\nplain\n[00:01] Bo: no'
    expect(replaceSpeakerPrefixes(text, () => 'P1')).toBe('P1: x\r\n  P1: hi: there\nplain\n[00:01] Bo: no')
  })

  it('locates segments in the text they were parsed from', () => {
    const text = 'Lead.\nAna:   one\n  two  \n\nBen:\nthree'
    const located = parseTranscriptWithOffsets(text)
    expect(located.map((s) => [s.speaker, s.text])).toEqual([
      [null, 'Lead.'],
      ['Ana', 'one two'],
      ['Ben', 'three'],
    ])
    expect(text.slice(located[1]!.startChar, located[1]!.endChar)).toBe('one\n  two')
    expect(text.slice(located[2]!.startChar, located[2]!.endChar)).toBe('three')
  })
})

describe('speakerPrefix: line breaks and Unicode forms', () => {
  it('treats a lone \\r as a line break and keeps the original line endings', () => {
    const text = 'Ana: hi\rBen: yo\r\nCleo:\rplain'
    expect(detectSpeakers(text).map((s) => s.name)).toEqual(['Ana', 'Ben', 'Cleo'])
    expect(replaceSpeakerPrefixes(text, (name) => `<${name}>`)).toBe('<Ana>: hi\r<Ben>: yo\r\n<Cleo>:\rplain')
  })

  it('still recognises the prefix when the line contains U+2028 or U+2029', () => {
    for (const sep of ['\u2028', '\u2029']) {
      const text = `Ana: hi${sep}there`
      expect(detectSpeakers(text).map((s) => s.name)).toEqual(['Ana'])
      expect(replaceSpeakerPrefixes(text, () => 'P1')).toBe(`P1: hi${sep}there`)
    }
  })

  it('recognises a name with a decomposed accent as the same speaker as the precomposed one', () => {
    const text = 'Jose\u0301: hi\nJos\u00e9: yo'
    expect(detectSpeakers(text)).toHaveLength(1)
    expect(replaceSpeakerPrefixes(text, () => 'P1')).toBe('P1: hi\nP1: yo')
  })
})
