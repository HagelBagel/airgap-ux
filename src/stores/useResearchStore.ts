/**
 * useResearchStore.ts
 *
 * The single Pinia store that bridges the UI and the AI analysis.
 * It talks to an AnalysisProvider (the in-browser worker by default) and holds
 * the reactive state; the worker details live in WorkerAnalysisProvider.
 *
 * Toggle MOCK_MODE in src/featureFlags.ts.
 */

import { defineStore } from 'pinia';
import { ref, readonly } from 'vue';

import type { Evidence, JobCard, ProcessingStage, ResearchProject, SpeakerSegment } from '../domain/types';
import { computeOpportunityScore } from '../domain/opportunity/opportunityScore';
import { deriveCardScores } from '../domain/opportunity/cardScores';
import { MOCK_MODE } from '../featureFlags';
import type { AnalysisProvider } from '../services/ai/analysisProvider';
import { WorkerAnalysisProvider } from '../services/ai/workerAnalysisProvider';

// Re-export so existing consumers (e.g. ResearchDashboard) can keep importing
// MOCK_MODE from this module without breaking changes.
export { MOCK_MODE };

// ─── Provider ───────────────────────────────────────────────────────────────────
let analysisProviderFactory: () => AnalysisProvider = () => new WorkerAnalysisProvider();

/** Choose which AnalysisProvider new stores use (tests pass a fake). */
export function setAnalysisProviderFactory(factory: () => AnalysisProvider): void {
  analysisProviderFactory = factory;
}

// ─── Store ──────────────────────────────────────────────────────────────────────
export const useResearchStore = defineStore('research', () => {

  // ── Public reactive state ────────────────────────────────────────────────────

  /** Current stage of the AI pipeline. Drives UI status indicators. */
  const processingStage = ref<ProcessingStage>('idle');

  /** 0–1 fraction for progress bars and the Power Meter widget. */
  const loadProgress = ref(0);

  /** The active research project: segments, job cards, metadata. */
  const currentProject = ref<ResearchProject | null>(null);

  /** Last pipeline error message, or null when healthy. */
  const error = ref<string | null>(null);

  /** Human-readable progress detail from the provider (e.g. batch counters). */
  const processingDetail = ref('');

  /** True when analysis used deterministic fallback extraction. */
  const usedFallback = ref(false);

  /** Epoch ms when current processing run started. */
  const processingStartedAt = ref<number | null>(null);

  // ── Internal analysis state ──────────────────────────────────────────────────

  let provider: AnalysisProvider | null = null;

  /** Identifies the current run; a result from an older run is dropped. */
  let runId = 0;
  let running = false;

  /**
   * The Project from the API that the analysis belongs to. Job cards are not
   * saved yet (HFP-005), so the analysis lives only in memory, per Project.
   */
  let openProjectRef: { id: string; name: string } | null = null;

  // ── Actions ──────────────────────────────────────────────────────────────────

  /**
   * Primary entry point: run JTBD analysis on transcript segments.
   *
   * Resolves when the run ends. A failure is shown through `error` and stage
   * 'error'. Rejects only when the call is refused because another analysis is
   * already pending or running; a refused call changes no state.
   */
  async function analyzeSegments(segments: SpeakerSegment[], projectName: string): Promise<void> {
    if (running) {
      throw new Error('An analysis is already running.');
    }
    running = true;
    const myRun = ++runId;

    error.value           = null;
    usedFallback.value    = false;
    processingStartedAt.value = Date.now();
    processingStage.value = 'loading-models';
    loadProgress.value    = 0;
    processingDetail.value = '';
    ensureProject(projectName);
    currentProject.value!.segments = segments;

    provider ??= analysisProviderFactory();

    try {
      const result = await provider.analyze(segments, (p) => {
        if (myRun !== runId) return;
        processingStage.value  = p.stage;
        loadProgress.value     = p.progress;
        processingDetail.value = p.detail ?? '';
      });
      if (myRun !== runId) return;
      const jobCards = withDerivedScores(result.jobCards);
      ensureProject();
      currentProject.value!.jobCards = jobCards;
      usedFallback.value     = result.usedFallback;
      processingStage.value  = 'done';
      loadProgress.value     = 1;
      processingDetail.value = '';
    } catch (e) {
      if (myRun !== runId) return;
      error.value            = e instanceof Error ? e.message : String(e);
      processingStage.value  = 'error';
      processingDetail.value = '';
    } finally {
      if (myRun === runId) running = false;
    }
  }

  /**
   * Point the analysis at a Project from the API. Switching to a different
   * Project discards the in-memory analysis; re-opening the same Project
   * (e.g. after visiting the project list) keeps it.
   */
  function openProject(project: { id: string; name: string }): void {
    if (openProjectRef?.id !== project.id) {
      resetProject();
    }
    openProjectRef = { id: project.id, name: project.name };
  }

  /**
   * Cancel any running analysis and reset all state.
   * Call before processing a new set of files.
   */
  function resetProject(): void {
    provider?.cancel();
    runId++;
    running             = false;
    currentProject.value  = null;
    processingStage.value = 'idle';
    loadProgress.value    = 0;
    error.value           = null;
    usedFallback.value    = false;
    processingDetail.value = '';
    processingStartedAt.value = null;
  }

  /**
   * Like resetProject, but also forgets which Project is open. For sign-out:
   * the next user must not inherit the previous one's open Project.
   */
  function clearForSignOut(): void {
    resetProject();
    openProjectRef = null;
  }

  /**
   * Manually adjust a job card's Importance or Satisfaction score.
   * Stores the value as an override that wins over the one computed from the
   * ratings, then re-derives the Opportunity Score.
   * This backs the slider controls in the Evidence Drawer (V1 refinement step).
   */
  function updateCardScore(
    cardId: string,
    patch: { importance?: number; satisfaction?: number },
  ): void {
    if (!currentProject.value) return;
    const card = currentProject.value.jobCards.find(c => c.id === cardId);
    if (!card) return;

    if (patch.importance !== undefined)   card.importanceOverride   = patch.importance;
    if (patch.satisfaction !== undefined) card.satisfactionOverride = patch.satisfaction;
    refreshScores(card);
  }

  /**
   * Create a manual job card from selected text.
   *
   * @param text - Selected transcript text
   * @param speakerId - ID of the speaker who said the text
   * @param location - Segment and offsets of the selection; no card is created without it
   */
  function createManualCard(
    text: string,
    speakerId: string,
    location?: { segmentId: string; startOffset: number; endOffset: number },
  ): void {
    // Evidence must point at a segment; without a location there is nothing to point at.
    if (!location) return;
    ensureProject();
    
    const segment = currentProject.value!.segments.find(s => s.id === location.segmentId);
    // The selection must be exactly what the offsets point at.
    if (!segment || segment.text.slice(location.startOffset, location.endOffset) !== text) return;
    const evidence: Evidence[] = [{
      segmentId: segment.id,
      speakerId,
      startOffset: location.startOffset,
      endOffset: location.endOffset,
      text,
      match: 'exact',
      startTime: segment.startTime,
      endTime: segment.endTime,
    }];

    const newCard: JobCard = {
      id: crypto.randomUUID(),
      description: 'Manual Entry',
      // Placeholders; refreshScores derives the real numbers from the rating below.
      averageImportance: 0,
      averageSatisfaction: 0,
      opportunityScore: 0,
      hasTension: false,
      evidence,
      speakerOutcomes: [{
        speakerId,
        description: 'Manual Entry',
        importance: 5,
        satisfaction: 5,
        opportunityScore: computeOpportunityScore(5, 5),
        evidence,
      }],
      hasBeenManuallyEdited: true,
    };
    
    refreshScores(newCard);
    currentProject.value!.jobCards.push(newCard);
  }

  /**
   * Prepare simplified export data with schema: Outcome, Speaker, Importance, Satisfaction, Quote
   * 
   * Returns a flat array where each row represents a speaker's view of a job card.
   * Manual entries are included with their description as the Outcome.
   */
  function prepareExportData(): Array<{
    Outcome: string
    Speaker: string
    Importance: number
    Satisfaction: number
    Quote: string
  }> {
    if (!currentProject.value) return [];

    const exportData: Array<{
      Outcome: string
      Speaker: string
      Importance: number
      Satisfaction: number
      Quote: string
    }> = [];

    for (const card of currentProject.value.jobCards) {
      for (const outcome of card.speakerOutcomes) {
        // Concatenate all evidence text for this speaker outcome
        const quoteText = outcome.evidence
          .map(e => e.text)
          .filter(Boolean)
          .join(' '); // Join with space between quotes

        exportData.push({
          Outcome: outcome.description,
          Speaker: outcome.speakerId,
          Importance: outcome.importance,
          Satisfaction: outcome.satisfaction,
          Quote: quoteText
        });
      }
    }

    return exportData;
  }

  /**
   * Merge multiple job cards into a single primary card.
   *
   * Behavior:
   * - Takes the first cardId as the primary card
   * - Merges per participant (ADR 0004): the primary's rating wins, the other
   *   card's evidence moves onto it, new participants move over
   * - Re-derives averages, score and tension from the ratings
   * - Removes secondary cards from the jobCards array
   * - Sets hasBeenManuallyEdited flag on the primary card to true
   *
   * @param cardIds - Array of card IDs to merge (first is primary)
   */
  function mergeCards(cardIds: string[]): void {
    if (!currentProject.value || cardIds.length < 2) return;

    const primaryId = cardIds[0]!;
    const secondaryIds = new Set(cardIds.slice(1));

    const primaryCard = currentProject.value.jobCards.find(c => c.id === primaryId);
    if (!primaryCard) return;

    // Merged cards, in the order of cardIds (the earlier one wins a clash).
    const cardsToMerge = cardIds.slice(1)
      .map(id => currentProject.value!.jobCards.find(c => c.id === id))
      .filter((c): c is JobCard => c !== undefined && c !== primaryCard);

    // ADR 0004: per participant, the primary card's rating wins and the merged
    // card's excerpts move onto it; a participant only on a merged card moves over.
    const keyOf = (e: Evidence) => `${e.segmentId}:${e.startOffset}:${e.endOffset}`;
    const addNew = (target: Evidence[], extra: Evidence[]) => {
      const seen = new Set(target.map(keyOf));
      for (const e of extra) {
        if (!seen.has(keyOf(e))) { target.push(e); seen.add(keyOf(e)); }
      }
    };
    const outcomes = primaryCard.speakerOutcomes.map(o => ({ ...o, evidence: [...o.evidence] }));
    const cardEvidence = [...primaryCard.evidence];
    for (const card of cardsToMerge) {
      for (const o of card.speakerOutcomes) {
        const mine = outcomes.find(x => x.speakerId === o.speakerId);
        if (mine) addNew(mine.evidence, o.evidence);
        else outcomes.push({ ...o, evidence: [...o.evidence] });
      }
      addNew(cardEvidence, card.evidence);
    }

    primaryCard.evidence = cardEvidence;
    primaryCard.speakerOutcomes = outcomes;
    // Only the primary card's override counts; a merged card's is dropped.
    primaryCard.importanceOverride = primaryCard.importanceOverride ?? null;
    primaryCard.satisfactionOverride = primaryCard.satisfactionOverride ?? null;
    refreshScores(primaryCard);
    primaryCard.hasBeenManuallyEdited = true;

    // Remove secondary cards from the array
    currentProject.value.jobCards = currentProject.value.jobCards.filter(
      c => c.id !== primaryId && !secondaryIds.has(c.id),
    );
    currentProject.value.jobCards.unshift(primaryCard);
  }

  // ── Internal helpers ─────────────────────────────────────────────────────────

  function ensureProject(name?: string): void {
    if (!currentProject.value) {
      currentProject.value = {
        id:        openProjectRef?.id ?? crypto.randomUUID(),
        name:      openProjectRef?.name ?? name ?? 'Untitled Project',
        createdAt: Date.now(),
        segments:  [],
        jobCards:  [],
      };
    }
  }

  /**
   * The only writer of the card-level numbers: derives them from the ratings
   * and overrides (see deriveCardScores).
   */
  function refreshScores(card: JobCard): void {
    Object.assign(card, deriveCardScores(card));
  }

  function withDerivedScores(jobCards: JobCard[]): JobCard[] {
    return jobCards.map(card => {
      if (!card.speakerOutcomes.length) return card;
      const copy = { ...card };
      refreshScores(copy);
      return copy;
    });
  }

  // ── Public API ───────────────────────────────────────────────────────────────

  return {
    // State (readonly refs — mutations go through actions)
    processingStage: readonly(processingStage),
    loadProgress:    readonly(loadProgress),
    currentProject:  readonly(currentProject),
    error:           readonly(error),
    processingDetail: readonly(processingDetail),
    usedFallback:    readonly(usedFallback),
    processingStartedAt: readonly(processingStartedAt),

    // Actions
    analyzeSegments,
    openProject,
    resetProject,
    clearForSignOut,
    updateCardScore,
    mergeCards,
    createManualCard,
    prepareExportData,

    // Expose the toggle value so components can show "Mock Mode" badges
    MOCK_MODE,
  };
});
