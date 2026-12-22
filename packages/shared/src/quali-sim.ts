/**
 * Qualifying rehearsal (spec 25): one out lap, two flying laps and the lap back. Pure: it follows
 * the lap counter of the game.
 */

export type QualiPhase = 'out' | 'fly1' | 'fly2' | 'in' | 'done';

export interface QualiSim {
  phase: QualiPhase;
  /** Lap counter the current phase is running on. */
  lap: number;
  /** The flying laps closed so far; null for an invalid one. */
  times: (number | null)[];
}

const NEXT: Record<QualiPhase, QualiPhase> = {
  out: 'fly1',
  fly1: 'fly2',
  fly2: 'in',
  in: 'done',
  done: 'done',
};

export const startQuali = (lap: number): QualiSim => ({ phase: 'out', lap, times: [] });

/**
 * Advances when the lap counter moves on by one. `closedMs` is the time of the lap just closed and
 * `closedValid` whether it counted. Null when the counter jumps (restart, menu): the run is over.
 */
export function qualiStep(
  sim: QualiSim,
  lap: number,
  closedMs: number | null,
  closedValid: boolean,
): QualiSim | null {
  if (sim.phase === 'done' || lap === sim.lap) return sim;
  if (lap !== sim.lap + 1) return null;
  const timed = sim.phase === 'fly1' || sim.phase === 'fly2';
  return {
    phase: NEXT[sim.phase],
    lap,
    times: timed ? [...sim.times, closedValid ? closedMs : null] : sim.times,
  };
}

export function qualiBest(sim: Pick<QualiSim, 'times'>): number | null {
  const valid = sim.times.filter((t): t is number => t !== null);
  return valid.length ? Math.min(...valid) : null;
}
