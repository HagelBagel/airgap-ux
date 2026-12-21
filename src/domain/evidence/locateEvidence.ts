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

function toEvidence(segment: SpeakerSegment, start: number, end: number): Evidence {
  return {
    segmentId: segment.id,
    speakerId: segment.speakerId,
    startOffset: start,
    endOffset: end,
    text: segment.text.slice(start, end),
    startTime: segment.startTime,
    endTime: segment.endTime,
  };
}

/**
 * Finds `quote` in `segments`. An exact substring (then a case-insensitive one)
 * gives offsets that slice back to the quote. If the model paraphrased, the
 * segment with the best word overlap is used and the evidence is that segment's
 * whole trimmed text. Returns null when the quote can't be placed.
 */
export function locateEvidence(quote: string, segments: readonly SpeakerSegment[]): Evidence | null {
  const needle = quote.trim();
  if (!needle) return null;

  for (const segment of segments) {
    const start = segment.text.indexOf(needle);
    if (start !== -1) return toEvidence(segment, start, start + needle.length);
  }

  const lowerNeedle = needle.toLowerCase();
  for (const segment of segments) {
    const lower = segment.text.toLowerCase();
    // Lower-casing can change the length for a few characters; only trust equal-length text.
    if (lower.length !== segment.text.length) continue;
    const start = lower.indexOf(lowerNeedle);
    if (start !== -1) return toEvidence(segment, start, start + needle.length);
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
  return end > start ? toEvidence(best, start, end) : null;
}
