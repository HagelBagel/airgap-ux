/**
 * Speaker-prefix recognition for plain-text transcripts. This is the one place
 * that decides what counts as a "Name:" prefix; the parser, the app's preview
 * and the server's name replacement all use it. Pure and framework-free.
 *
 * Offsets are UTF-16 code unit indexes into the string passed in, so they can
 * be used with `String.prototype.slice` on both sides of the API.
 */

// A short name starting with a letter or digit, followed by a colon.
// Combining marks are allowed so a decomposed accent (e + U+0301) is a name
// character; the dotAll flag lets U+2028/U+2029 inside the rest of the line.
const SPEAKER_LINE = /^([\p{L}\p{N}][\p{L}\p{M}\p{N}_ .'-]{0,39}):(.*)$/su;

// "Name [m:ss]:", "Name [mm:ss]:" or "Name [h:mm:ss]:". The name follows the
// same rules as above; the text may follow the colon or start on the next line.
const TIMESTAMPED_LINE = /^([\p{L}\p{N}][\p{L}\p{M}\p{N}_ .'-]{0,39}?)\s*(\[(?:[0-5]?\d:[0-5]\d|\d:[0-5]\d:[0-5]\d)\]):(.*)$/su;

/** Which prefix forms to recognise: both, only "Name [00:07]:", or only "Name:". */
export type PrefixMode = 'any' | 'timestamped' | 'plain';

export interface SpeakerPrefix {
  /** The name as written, without surrounding spaces. */
  name: string;
  /** Index of the first character of the name within the line. */
  start: number;
  /** Index just after the colon within the line. */
  end: number;
  /** The bracketed timestamp ("[00:07]") of a timestamped prefix; absent otherwise. */
  timestamp?: string;
}

/** A line of the text with its position. `start` is the index of its first character. */
export interface TranscriptLine {
  text: string;
  start: number;
}

/**
 * Recognise a "Name:" prefix at the start of one line (leading whitespace is
 * allowed). Returns null when the line has none. `mode` 'any' (default) takes
 * both forms, "Name [00:07]:" first; 'timestamped' and 'plain' take one form.
 */
export function matchSpeakerPrefix(
  line: string,
  mode: PrefixMode = 'any',
): SpeakerPrefix | null {
  const leading = line.length - line.trimStart().length;
  if (mode !== 'plain') {
    const match = TIMESTAMPED_LINE.exec(line.trim());
    if (match) {
      return {
        name: match[1]!.trim(),
        start: leading,
        end: leading + line.trim().length - match[3]!.length,
        timestamp: match[2]!,
      };
    }
    if (mode === 'timestamped') return null;
  }
  const match = SPEAKER_LINE.exec(line.trim());
  if (!match) return null;
  const raw = match[1]!;
  return {
    name: raw.trim(),
    start: leading,
    end: leading + raw.length + 1,
  };
}

/**
 * The one place that decides how a file is read: 'timestamped' when at least
 * one line starts with a timestamped prefix ("MG [00:07]:"), else 'plain'.
 */
export function prefixModeFor(text: string): 'timestamped' | 'plain' {
  return splitLines(text).some(line => matchSpeakerPrefix(line.text, 'timestamped') !== null)
    ? 'timestamped'
    : 'plain';
}

/**
 * In a file with timestamped prefixes, only those count as speakers and the
 * text before the first one is a metadata block that is not stored.
 */
export interface SpeakerTextAnalysis {
  timestamped: boolean;
  /** The metadata block, trimmed; empty when there is none. */
  metadataBlock: string;
  /** Lines after the block that look like "Name: text" but have no timestamp. */
  untimestampedLines: string[];
}

export function analyzeSpeakerText(text: string): SpeakerTextAnalysis {
  if (prefixModeFor(text) === 'plain') return { timestamped: false, metadataBlock: '', untimestampedLines: [] };
  const lines = splitLines(text);
  const first = lines.findIndex(line => matchSpeakerPrefix(line.text, 'timestamped') !== null);
  return {
    timestamped: true,
    metadataBlock: lines.slice(0, first).map(l => l.text).join('\n').trim(),
    untimestampedLines: lines
      .slice(first + 1)
      .filter(line => matchSpeakerPrefix(line.text, 'timestamped') === null && matchSpeakerPrefix(line.text, 'plain') !== null)
      .map(line => line.text.trim()),
  };
}

/**
 * Split text into lines on \n, \r\n or a lone \r (\r\n is one break), keeping
 * each line's start index. U+2028 and U+2029 do not break a line.
 */
export function splitLines(text: string): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  const separator = /\r\n|\r|\n/g;
  let start = 0;
  for (;;) {
    const found = separator.exec(text);
    const end = found ? found.index : text.length;
    lines.push({ text: text.slice(start, end), start });
    if (!found) return lines;
    start = found.index + found[0].length;
  }
}

/**
 * Two names are the same speaker when they differ only in case, in
 * surrounding spaces or in Unicode form (decomposed or precomposed accents).
 */
export function speakerKey(name: string): string {
  return name.normalize('NFC').trim().toLowerCase();
}

export interface DetectedSpeaker {
  /** The first spelling seen in the text. */
  name: string;
  key: string;
}

/**
 * Every speaker named by a recognised prefix, in order of first appearance,
 * including a speaker whose only line is "Name:" with no text.
 */
export function detectSpeakers(text: string): DetectedSpeaker[] {
  const seen = new Map<string, DetectedSpeaker>();
  const mode = prefixModeFor(text);
  for (const line of splitLines(text)) {
    const prefix = matchSpeakerPrefix(line.text, mode);
    if (!prefix) continue;
    const key = speakerKey(prefix.name);
    if (!seen.has(key)) seen.set(key, { name: prefix.name, key });
  }
  return [...seen.values()];
}

/**
 * Replace every recognised prefix with `labelFor(name)` followed by a colon
 * ("Ana :" becomes "P1:"), or by the timestamp and colon ("MG [00:07]:"
 * becomes "P2 [00:07]:"). Everything else, including line endings and the
 * text after the colon, stays exactly as written, except that in a file with
 * timestamped prefixes the text before the first one (the metadata block) is
 * dropped.
 */
export function replaceSpeakerPrefixes(text: string, labelFor: (_name: string) => string): string {
  let out = '';
  let copiedTo = 0;
  const mode = prefixModeFor(text);
  let seenPrefix = false;
  for (const line of splitLines(text)) {
    const prefix = matchSpeakerPrefix(line.text, mode);
    if (!prefix) continue;
    if (mode === 'timestamped' && !seenPrefix) copiedTo = line.start + prefix.start;
    seenPrefix = true;
    out += text.slice(copiedTo, line.start + prefix.start) + labelFor(prefix.name) + (prefix.timestamp ? ` ${prefix.timestamp}:` : ':');
    copiedTo = line.start + prefix.end;
  }
  return out + text.slice(copiedTo);
}
