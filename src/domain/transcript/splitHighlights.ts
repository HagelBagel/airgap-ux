export interface HighlightSegment {
  text: string
  highlighted: boolean
}

/** Split text into plain and highlighted segments. Matching is literal and case-insensitive. */
export function splitHighlights(text: string, needles: string[]): HighlightSegment[] {
  const ranges: Array<[number, number]> = []
  for (const needle of needles) {
    if (!needle) continue
    const regex = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
    for (const match of text.matchAll(regex)) {
      ranges.push([match.index, match.index + match[0].length])
    }
  }
  if (ranges.length === 0) return [{ text, highlighted: false }]

  // Merge overlapping or adjacent ranges so no text is rendered twice
  ranges.sort((x, y) => x[0] - y[0])
  const merged: Array<[number, number]> = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }

  const segments: HighlightSegment[] = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), highlighted: false })
    segments.push({ text: text.slice(start, end), highlighted: true })
    cursor = end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), highlighted: false })
  return segments
}

/** Split text into plain and highlighted segments by [start, end) offsets. Ranges are clamped to the text. */
export function splitByRanges(text: string, ranges: ReadonlyArray<readonly [number, number]>): HighlightSegment[] {
  const clamped = ranges
    .map(([start, end]) => [Math.max(0, start), Math.min(text.length, end)] as [number, number])
    .filter(([start, end]) => end > start)
    .sort((x, y) => x[0] - y[0])
  if (clamped.length === 0) return [{ text, highlighted: false }]

  const merged: Array<[number, number]> = []
  for (const range of clamped) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }

  const segments: HighlightSegment[] = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), highlighted: false })
    segments.push({ text: text.slice(start, end), highlighted: true })
    cursor = end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), highlighted: false })
  return segments
}
