/**
 * Core domain types for AirGap UX.
 * All AI inference and scoring results are represented with these interfaces.
 */

/** A speech segment attributed to a single speaker. Text transcripts have no timestamps. */
export interface SpeakerSegment {
  /** Stable id of the stored segment (ADR 0004); evidence points at it. */
  id: string;
  speakerId: string;
  text: string;
  startTime?: number; // seconds
  endTime?: number;   // seconds
}

/** A verbatim (or near-verbatim) quote used to justify an Importance or Satisfaction score. */
export interface Evidence {
  /** The segment the quote comes from. Never empty: unplaceable quotes are dropped. */
  segmentId: string;
  speakerId: string;
  /** Offsets into the segment text (UTF-16, end exclusive), as in ADR 0004. */
  startOffset: number;
  endOffset: number;
  /** Cached copy of segment.text.slice(startOffset, endOffset). */
  text: string;
  /** 'exact' when the quote was found verbatim (or differing only in case); 'approximate' when only its words matched. */
  match: 'exact' | 'approximate';
  startTime?: number; // seconds
  endTime?: number;   // seconds
}

/**
 * One speaker's scored view of a single Desired Outcome.
 * opportunityScore = importance + max(importance − satisfaction, 0)
 */
export interface SpeakerOutcome {
  speakerId: string;
  description: string;
  importance: number;    // 1–10
  satisfaction: number;  // 1–10
  opportunityScore: number;
  evidence: Evidence[];
}

/**
 * A consolidated Job Card aggregating all speakers' views on one Desired Outcome.
 * hasTension = true when satisfaction differs by more than 3 points across speakers.
 */
export interface JobCard {
  id: string;
  description: string;
  averageImportance: number;
  averageSatisfaction: number;
  opportunityScore: number; // derived from average I and S
  hasTension: boolean;
  evidence: Evidence[];
  speakerOutcomes: SpeakerOutcome[];
  hasBeenManuallyEdited?: boolean; // Set to true when manually merged or edited via UI
  /** Slider overrides (ADR 0004). When set they win over the value computed from the ratings. */
  importanceOverride?: number | null;
  satisfactionOverride?: number | null;
}

/** Recursively readonly view of a type, for code that only reads (e.g. data from the readonly store). */
export type ReadonlyDeep<T> = T extends readonly (infer U)[]
  ? readonly ReadonlyDeep<U>[]
  : T extends object
    ? { readonly [K in keyof T]: ReadonlyDeep<T[K]> }
    : T;

/** Full state of a research project persisted in IndexedDB. */
export interface ResearchProject {
  id: string;
  name: string;
  createdAt: number;       // epoch ms
  segments: SpeakerSegment[];
  jobCards: JobCard[];
}

/** Lifecycle stages of the AI processing pipeline. */
export type ProcessingStage =
  | 'idle'
  | 'loading-models'
  | 'extracting'
  | 'scoring'
  | 'done'
  | 'error';
