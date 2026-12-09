import type { RadioCandidate, RadioPriority } from './types.ts';

/** Rolling limits for race speech. An entry ages out at either boundary. */
export const RACE_RADIO_BUDGET = { routine: 3, total: 5, laps: 3, ms: 300_000 } as const;

export const importanceOf = (candidate: RadioCandidate, priority: RadioPriority) =>
  priority === 'critical' ? 'protected' : (candidate.importance ?? 'routine');

export const importanceRank = { protected: 0, high: 1, routine: 2 } as const;
export type CallImportance = ReturnType<typeof importanceOf>;

/** A measurable error, with a trusted diagnosis, may justify an extra coaching call. */
export function significantCorrection(costMs: number, lossMs: number | null, recurring: boolean) {
  return (
    costMs >= 450 ||
    (costMs >= 275 && (lossMs ?? 0) >= 900) ||
    (recurring && costMs >= 250 && (lossMs ?? 0) >= 600)
  );
}
