import { describe, it, expect } from 'vitest'
import { splitHighlights } from './splitHighlights'

const plain = (text: string) => ({ text, highlighted: false })
const hit = (text: string) => ({ text, highlighted: true })

describe('splitHighlights', () => {
  it('returns the whole text unhighlighted when nothing matches', () => {
    expect(splitHighlights('hello world', ['xyz'])).toEqual([plain('hello world')])
  })

  it('returns the whole text unhighlighted when there are no needles', () => {
    expect(splitHighlights('hello world', [])).toEqual([plain('hello world')])
  })

  it('splits around a match in the middle', () => {
    expect(splitHighlights('one two three', ['two'])).toEqual([
      plain('one '),
      hit('two'),
      plain(' three')
    ])
  })

  it('highlights every repeated match of one needle', () => {
    expect(splitHighlights('a b a', ['a'])).toEqual([hit('a'), plain(' b '), hit('a')])
  })

  it('highlights several needles', () => {
    expect(splitHighlights('red and blue', ['red', 'blue'])).toEqual([
      hit('red'),
      plain(' and '),
      hit('blue')
    ])
  })

  it('merges overlapping matches so no text appears twice', () => {
    expect(splitHighlights('abcdef', ['abcd', 'cdef'])).toEqual([hit('abcdef')])
  })

  it('merges adjacent matches into one highlighted segment', () => {
    expect(splitHighlights('foobar!', ['foo', 'bar'])).toEqual([hit('foobar'), plain('!')])
  })

  it('matches regex special characters literally', () => {
    expect(splitHighlights('a.b (c) axb', ['a.b (c)'])).toEqual([hit('a.b (c)'), plain(' axb')])
    expect(splitHighlights('axb', ['a.b'])).toEqual([plain('axb')])
  })

  it('matches case-insensitively and keeps the original casing', () => {
    expect(splitHighlights('Slow Search', ['slow search'])).toEqual([hit('Slow Search')])
  })

  it('ignores an empty-string needle', () => {
    expect(splitHighlights('abc', [''])).toEqual([plain('abc')])
  })
})
