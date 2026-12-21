/**
 * Plain-text transcript parser.
 * Turns "Name: text" lines into SpeakerSegments. Pure and framework-free.
 */

import type { SpeakerSegment } from '../types.ts';
import { hasTimestampedPrefixes, matchSpeakerPrefix, splitLines } from './speakerPrefix.ts';

/** Speaker used for text that appears before the first "Name:" line. */
export const UNKNOWN_SPEAKER = 'Unknown';

/** A parsed segment with its position in the text it was parsed from. */
export interface LocatedSegment {
  /** The name from the prefix, or null for text before the first prefix. */
  speaker: string | null;
  text: string;
  /** Index of the first character of `text` in the parsed string. */
  startChar: number;
  /** Index just after the last character of `text`. */
  endChar: number;
}

/**
 * Parse into segments and keep where each one sits in `transcript`, so
 * `transcript.slice(startChar, endChar)` is the segment's text (continuation
 * lines are joined with a space in `text`, so they differ in whitespace).
 * Segments with no text are dropped.
 */
export function parseTranscriptWithOffsets(transcript: string): LocatedSegment[] {
  const segments: LocatedSegment[] = [];
  let current: LocatedSegment | null = null;
  const timestamped = hasTimestampedPrefixes(transcript);

  for (const line of splitLines(transcript)) {
    const prefix = matchSpeakerPrefix(line.text, timestamped ? 'timestamped' : 'plain');
    // The part of the line that is spoken text: everything after the prefix.
    const from = prefix ? prefix.end : 0;
    const body = line.text.slice(from);
    const text = body.trim();

    if (prefix) {
      current = { speaker: prefix.name, text: '', startChar: 0, endChar: 0 };
      segments.push(current);
    } else if (!text) {
      continue;
    } else if (!current) {
      current = { speaker: null, text: '', startChar: 0, endChar: 0 };
      segments.push(current);
    }
    if (!text) continue;

    const startChar = line.start + from + (body.length - body.trimStart().length);
    if (!current.text) current.startChar = startChar;
    current.text = current.text ? `${current.text} ${text}` : text;
    current.endChar = startChar + text.length;
  }

  return segments.filter(segment => segment.text.length > 0);
}

/**
 * Parse a plain-text transcript into speaker segments.
 * A "Name: text" line starts a new segment; other non-empty lines continue the
 * previous one. Blank lines are ignored. Segments have no timestamps.
 */
export function parsePlainTextTranscript(transcript: string): SpeakerSegment[] {
  return parseTranscriptWithOffsets(transcript).map(segment => ({
    speakerId: segment.speaker ?? UNKNOWN_SPEAKER,
    text: segment.text,
  }));
}
