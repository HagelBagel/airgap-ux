import type { JobCard, ProcessingStage, SpeakerSegment } from '../../domain/types';

/** A progress update from a running analysis. */
export interface AnalysisProgress {
  stage: ProcessingStage;
  /** 0–1 completion fraction. */
  progress: number;
  detail?: string;
}

export interface AnalysisResult {
  jobCards: JobCard[];
  /** True when deterministic fallback extraction was used instead of LLM JSON output. */
  usedFallback: boolean;
}

/**
 * Runs JTBD analysis on transcript segments. The app does not care where the
 * model runs (ADR 0003): the in-browser worker is the first implementation.
 *
 * Concurrency: one run at a time per provider. A call to `analyze` while
 * another run is pending or running is refused: the returned promise rejects
 * with an "already running" error and the first run is not affected.
 *
 * `cancel()` stops the current run, if any, and rejects its promise with a
 * "cancelled" error. With no run active there is nothing to reject, but an
 * implementation may still release resources (the worker implementation
 * terminates its worker and unloads the model). After a cancel, `analyze` can
 * be called again.
 */
export interface AnalysisProvider {
  analyze(
    _segments: SpeakerSegment[],
    _onProgress: (_progress: AnalysisProgress) => void,
  ): Promise<AnalysisResult>;
  cancel(): void;
}
