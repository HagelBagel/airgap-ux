/**
 * Places a quote in the transcript: which segment, and where in its text.
 * Pure and framework-free.
 */

import type { Evidence, SpeakerSegment } from '../types';

/** A quote whose words must be found in a segment for the word-overlap fallback to accept it. */
const MIN_WORD_OVERLAP = 0.6;

function words(text: string): string[] {
  return text.toLowerCase().split(/\W+/).filter(Boolean);
}

function toEvidence(segment: SpeakerSegment, start: number, end: number, match: Evidence['match']): Evidence {
  return {
    segmentId: segment.id,
    speakerId: segment.speakerId,
    startOffset: start,
    endOffset: end,
    text: segment.text.slice(start, end),
    match,
    startTime: segment.startTime,
    endTime: segment.endTime,
  };
}

/** Finds `lowerNeedle` in the lower-cased text, as offsets into the original text (lower-casing can change the length). */
function findIgnoringCase(text: string, lowerNeedle: string): [number, number] | null {
  let lowered = '';
  const origin: number[] = []; // for each lowered code unit, where its source character starts in `text`
  const origEnd: number[] = []; // ... and where it ends
  let pos = 0;
  for (const ch of text) {
    const piece = ch.toLowerCase();
    for (let i = 0; i < piece.length; i++) {
      origin.push(pos);
      origEnd.push(pos + ch.length);
    }
    lowered += piece;
    pos += ch.length;
  }
  const idx = lowered.indexOf(lowerNeedle);
  if (idx === -1 || lowerNeedle.length === 0) return null;
  return [origin[idx]!, origEnd[idx + lowerNeedle.length - 1]!];
}

/**
 * Finds `quote` in `segments`. An exact substring (then a case-insensitive one)
 * gives offsets that slice back to the quote, with match 'exact'. If the model
 * paraphrased, the segment with the best word overlap is used and the evidence is
 * that segment's whole trimmed text, with match 'approximate'. Returns null when
 * the quote can't be placed.
 */
export function locateEvidence(quote: string, segments: readonly SpeakerSegment[]): Evidence | null {
  const needle = quote.trim();
  if (!needle) return null;

  for (const segment of segments) {
    const start = segment.text.indexOf(needle);
    if (start !== -1) return toEvidence(segment, start, start + needle.length, 'exact');
  }

  const lowerNeedle = needle.toLowerCase();
  for (const segment of segments) {
    const found = findIgnoringCase(segment.text, lowerNeedle);
    if (found) return toEvidence(segment, found[0], found[1], 'exact');
  }

  const quoteWords = new Set(words(needle));
  if (quoteWords.size === 0) return null;
  let best: SpeakerSegment | null = null;
  let bestScore = 0;
  for (const segment of segments) {
    const segWords = new Set(words(segment.text));
    let hits = 0;
    for (const w of quoteWords) if (segWords.has(w)) hits++;
    const score = hits / quoteWords.size;
    if (score > bestScore) {
      bestScore = score;
      best = segment;
    }
  }
  if (!best || bestScore < MIN_WORD_OVERLAP) return null;

  const start = best.text.length - best.text.trimStart().length;
  const end = best.text.trimEnd().length;
  return end > start ? toEvidence(best, start, end, 'approximate') : null;
}
