/**
 * AnalysisProvider backed by the in-browser AI worker (src/workers/ai.worker.ts).
 * This is the only place on the main thread that talks to that worker.
 */

import type { ProcessingStage, SpeakerSegment } from '../../domain/types';
import type { WorkerInMessage, WorkerOutMessage } from '../../workers/messages';
import { MOCK_MODE } from '../../featureFlags';
import type { AnalysisProgress, AnalysisProvider, AnalysisResult } from './analysisProvider';

interface ActiveRun {
  segments: SpeakerSegment[];
  onProgress: (_progress: AnalysisProgress) => void;
  resolve: (_result: AnalysisResult) => void;
  reject: (_error: Error) => void;
}

export class WorkerAnalysisProvider implements AnalysisProvider {
  private worker: Worker | null = null;
  private modelsReady = false;
  private run: ActiveRun | null = null;

  analyze(
    segments: SpeakerSegment[],
    onProgress: (_progress: AnalysisProgress) => void,
  ): Promise<AnalysisResult> {
    if (this.run) {
      return Promise.reject(new Error('An analysis is already running.'));
    }
    return new Promise<AnalysisResult>((resolve, reject) => {
      this.run = { segments, onProgress, resolve, reject };
      try {
        this.ensureWorker();
        if (this.modelsReady) {
          // Models already warmed up (e.g. second transcript in a session).
          this.postAnalysis(segments);
        } else {
          // RUN_JTBD_ANALYSIS is sent when MODELS_READY arrives.
          this.post({ type: 'LOAD_MODELS', payload: { mockMode: MOCK_MODE } });
        }
      } catch (e) {
        this.teardown(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  cancel(): void {
    this.teardown(new Error('Analysis cancelled'));
  }

  /**
   * Terminate and discard the worker (and the warm-up state that belongs to
   * it), then release the active run, if any, by rejecting it with `error`.
   */
  private teardown(error: Error): void {
    this.worker?.terminate();
    this.worker = null;
    this.modelsReady = false;
    const run = this.run;
    this.run = null;
    run?.reject(error);
  }

  /** Create the worker exactly once. */
  private ensureWorker(): void {
    if (this.worker) return;
    const worker = new Worker(
      new URL('../../workers/ai.worker.ts', import.meta.url),
      { type: 'module' },
    );
    this.worker = worker;
    // Ignore anything from a worker that is no longer the current one.
    worker.onmessage = (event: MessageEvent<WorkerOutMessage>) => {
      if (this.worker === worker) this.handle(event.data);
    };
    worker.onerror = (e: ErrorEvent) => {
      if (this.worker === worker) this.teardown(new Error(e.message));
    };
  }

  private post(msg: WorkerInMessage): void {
    this.worker?.postMessage(msg);
  }

  private postAnalysis(segments: SpeakerSegment[]): void {
    this.post({ type: 'RUN_JTBD_ANALYSIS', payload: { segments, mockMode: MOCK_MODE } });
  }

  private handle(msg: WorkerOutMessage): void {
    const run = this.run;
    if (!run) return;

    switch (msg.type) {
      case 'PROGRESS':
        run.onProgress({
          stage: msg.payload.stage as ProcessingStage,
          progress: msg.payload.progress,
          detail: msg.payload.detail,
        });
        break;

      case 'MODELS_READY':
        this.modelsReady = true;
        try {
          this.postAnalysis(run.segments);
        } catch (e) {
          this.teardown(e instanceof Error ? e : new Error(String(e)));
        }
        break;

      case 'ANALYSIS_COMPLETE':
        this.run = null;
        run.resolve({ jobCards: msg.payload.jobCards, usedFallback: msg.payload.usedFallback });
        break;

      case 'ERROR':
        this.fail(`[${msg.payload.stage}] ${msg.payload.message}`);
        break;
    }
  }

  private fail(message: string): void {
    const run = this.run;
    this.run = null;
    run?.reject(new Error(message));
  }
}
