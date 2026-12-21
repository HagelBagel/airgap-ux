/**
 * Card-level numbers, derived from the per-participant ratings (ADR 0004).
 * Nothing here is stored by hand: callers recompute after the ratings or an
 * override change. A slider override wins over the computed value, per field.
 */

import type { JobCard } from '../types';
import { computeOpportunityScore } from './opportunityScore';
import { averageOutcome, hasTension } from './variance';

export type DerivedCardScores = Pick<
  JobCard,
  'averageImportance' | 'averageSatisfaction' | 'opportunityScore' | 'hasTension'
>;

export function deriveCardScores(
  card: Pick<JobCard, 'speakerOutcomes' | 'importanceOverride' | 'satisfactionOverride'>,
): DerivedCardScores {
  const averageImportance =
    card.importanceOverride ?? averageOutcome(card.speakerOutcomes, 'importance');
  const averageSatisfaction =
    card.satisfactionOverride ?? averageOutcome(card.speakerOutcomes, 'satisfaction');
  return {
    averageImportance,
    averageSatisfaction,
    opportunityScore: computeOpportunityScore(averageImportance, averageSatisfaction),
    hasTension: hasTension(card.speakerOutcomes),
  };
}
