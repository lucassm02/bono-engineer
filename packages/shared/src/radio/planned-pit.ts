import { PIT_NEXT_LAP, PIT_THIS_LAP } from './phrases.ts';
import type { RadioRule } from './types.ts';

interface PlannedPitState {
  announced: Set<string>;
  panelShown: Set<string>;
  retryAfter: Map<string, number>;
  visited: Set<number>;
  inPits: boolean;
}

/** The driver's declared laps, independent of fuel/tyre estimates. One call per stage and stop. */
export const plannedPitRule: RadioRule<PlannedPitState> = {
  id: 'plannedPit',
  priority: 'strategy',
  modes: ['race'],
  perRace: true,
  init: () => ({
    announced: new Set(),
    panelShown: new Set(),
    retryAfter: new Map(),
    visited: new Set(),
    inPits: false,
  }),
  evaluate({ frame, t, audio, utteranceMs }, state) {
    const race = frame.race;
    const lap = frame.lap.lap;
    if (race?.state !== 'racing' || lap < 1 || frame.lap.finished) return [];

    const inPits = !!frame.stint?.inPits;
    if (inPits && !state.inPits) state.visited.add(lap);
    state.inPits = inPits;
    if (inPits || frame.pitTyreChange || frame.car.speedKmh < 30) return [];

    const planned = frame.plannedStops ?? [];
    const thisLap = planned.includes(lap) && !state.visited.has(lap);
    const pitLap = thisLap ? lap : lap + 1;
    if (!planned.includes(pitLap) || state.visited.has(pitLap)) return [];
    if (race.totalLaps > 0 && pitLap > race.totalLaps) return [];

    const key = `${pitLap}:${thisLap ? 'this' : 'next'}`;
    if (state.announced.has(key) || t < (state.retryAfter.get(key) ?? 0)) return [];
    const utterance = thisLap ? PIT_THIS_LAP : PIT_NEXT_LAP;
    if (state.panelShown.has(key) && (!audio || utteranceMs(utterance) === null)) return [];
    const trackLength = frame.track?.lengthM;
    const distance = frame.distanceM;
    const remainingMs =
      trackLength && distance !== null && distance >= 0 && distance <= trackLength
        ? ((trackLength - distance) * 3600) / frame.car.speedKmh
        : null;
    return [
      {
        key,
        utterance,
        label: `Box planejado · volta ${pitLap}`,
        evidence: { plannedLap: pitLap, stage: thisLap ? 'this' : 'next' },
        importance: thisLap ? 'protected' : 'high',
        weight: thisLap ? 100 : 75,
        needsFreeWindow: true,
        ...(remainingMs !== null ? { deadlineT: t + remainingMs } : {}),
      },
    ];
  },
  delivered(candidate, state, _ctx, outcome) {
    if (outcome === 'spoken') state.announced.add(candidate.key);
    else state.panelShown.add(candidate.key);
  },
  playbackFailed(key, t, state) {
    if (state.retryAfter.has(key)) return;
    state.retryAfter.set(key, t + 1000);
    state.announced.delete(key);
  },
};
