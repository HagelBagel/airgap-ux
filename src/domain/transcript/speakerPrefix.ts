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

export interface SpeakerPrefix {
  /** The name as written, without surrounding spaces. */
  name: string;
  /** Index of the first character of the name within the line. */
  start: number;
  /** Index just after the colon within the line. */
  end: number;
}

/** A line of the text with its position. `start` is the index of its first character. */
export interface TranscriptLine {
  text: string;
  start: number;
}

/**
 * Recognise a "Name:" prefix at the start of one line (leading whitespace is
 * allowed). Returns null when the line has none.
 */
export function matchSpeakerPrefix(line: string): SpeakerPrefix | null {
  const leading = line.length - line.trimStart().length;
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
  for (const line of splitLines(text)) {
    const prefix = matchSpeakerPrefix(line.text);
    if (!prefix) continue;
    const key = speakerKey(prefix.name);
    if (!seen.has(key)) seen.set(key, { name: prefix.name, key });
  }
  return [...seen.values()];
}

/**
 * Replace every recognised prefix with `labelFor(name)` followed by a colon
 * ("Ana :" becomes "P1:"). Everything else, including line endings and the
 * text after the colon, stays exactly as written.
 */
export function replaceSpeakerPrefixes(text: string, labelFor: (_name: string) => string): string {
  let out = '';
  let copiedTo = 0;
  for (const line of splitLines(text)) {
    const prefix = matchSpeakerPrefix(line.text);
    if (!prefix) continue;
    out += text.slice(copiedTo, line.start + prefix.start) + labelFor(prefix.name) + ':';
    copiedTo = line.start + prefix.end;
  }
  return out + text.slice(copiedTo);
}
