import type { Evidence, SpeakerSegment } from '../types';
import { locateEvidence } from './locateEvidence';

/**
 * Places each quote within one speaker's turn. Pass only that turn's segments,
 * so a quote can never be attributed to someone else's words. Quotes that can't
 * be placed are dropped.
 */
export function placeQuotes(quotes: readonly string[], turnSegments: readonly SpeakerSegment[]): Evidence[] {
  return quotes
    .map(quote => locateEvidence(quote, turnSegments))
    .filter((e): e is Evidence => e !== null);
}
