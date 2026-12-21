import type { Evidence, SpeakerSegment } from '../types';

/**
 * The quote as the transcript has it: the segment sliced by the offsets. If the
 * segment is missing or the slice no longer equals the cached text, the cached
 * text is returned.
 */
export function evidenceQuote(
  evidence: Pick<Evidence, 'startOffset' | 'endOffset' | 'text'>,
  segment: Pick<SpeakerSegment, 'text'> | undefined,
): string {
  const sliced = segment?.text.slice(evidence.startOffset, evidence.endOffset);
  return sliced === evidence.text ? sliced : evidence.text;
}
