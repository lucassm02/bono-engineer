import type { LiveFrame } from '../live.ts';
import { closeLaps, newBook } from './coaching.ts';
import {
  lapNumberSegment,
  MAX_RADIO_POSITION,
  MAX_RECORDED_LAP_NUMBER,
  positionSegment,
  RACE_BEST_FINAL_LAP,
  RACE_BEST_LAP_NOW,
  RACE_BEST_LAP_PREFIX,
  RACE_FINISH_RECOVERY,
  RACE_FLAG,
  RACE_HELLO,
  RACE_WELL_DONE,
  RADIO_HELLO,
  type RadioUtterance,
} from './phrases.ts';
import type { RadioRule } from './types.ts';

const GREETING_WINDOW_MS = 2_500;
const START_LINE_WINDOW_MS = 150;
const START_QUIET_MS = 12_000;
const FINISH_CALL_WINDOW_MS = 750;
const FINISH_TIMING_WAIT_MS = 500;

export function raceStartInProgress(frame: LiveFrame): boolean {
  return frame.lap.lap <= 0 || (frame.lap.lap === 1 && frame.lap.currentLapMs < START_QUIET_MS);
}

interface PresenceState {
  attempt: number | null;
  greeted: boolean;
  closed: boolean;
  book: ReturnType<typeof newBook>;
  best: { lap: number; lapMs: number } | null;
  lastBeforeFlag: number | null;
  finalValid: boolean;
}

export const racePresenceRule: RadioRule<PresenceState> = {
  id: 'racePresence',
  priority: 'summary',
  modes: ['race'],
  afterRace: true,
  perRace: true,
  init: () => ({
    attempt: null,
    greeted: false,
    closed: false,
    book: newBook(),
    best: null,
    lastBeforeFlag: null,
    finalValid: false,
  }),
  evaluate(ctx, state) {
    const { frame, t } = ctx;
    const race = frame.race;
    if (race?.startedAt === undefined) return [];
    if (state.attempt !== race.startedAt) {
      Object.assign(state, racePresenceRule.init(), { attempt: race.startedAt });
      for (const call of ctx.recentSpoken) {
        if (call.ruleId !== racePresenceRule.id || call.evidence?.attempt !== race.startedAt)
          continue;
        if (call.key === 'result') state.closed = true;
        else state.greeted = true;
      }
    }
    if (race.state === 'racing') {
      const lap = closeLaps(ctx, state.book);
      if (lap?.valid && (!state.best || lap.lapMs < state.best.lapMs))
        state.best = { lap: lap.lap, lapMs: lap.lapMs };
      state.lastBeforeFlag = frame.lap.lastLapMs;
      state.finalValid = frame.lap.lap === race.totalLaps && frame.lap.currentLapValid === true;
    }
    if (!ctx.audio || frame.flags?.loadingOrProcessing) return [];
    if (race.state === 'finished') {
      const finish = race.chequered ?? race.result;
      if (!finish || t - finish.at >= FINISH_CALL_WINDOW_MS || state.closed) return [];
      const position = finish.position;
      const positionCall =
        position !== null && position >= 1 && position <= MAX_RADIO_POSITION
          ? positionSegment(position)
          : null;
      const recovered = (finish.gainedOnFinalLap ?? 0) > 0;
      const finalMs =
        state.finalValid && frame.lap.lastLapMs !== state.lastBeforeFlag
          ? frame.lap.lastLapMs
          : null;
      if (
        state.best &&
        state.finalValid &&
        finalMs === null &&
        t - finish.at < FINISH_TIMING_WAIT_MS
      )
        return [];
      const finalBest = finalMs !== null && (!state.best || finalMs < state.best.lapMs);
      const previousBest =
        state.best && (!state.finalValid || finalMs !== null) && !finalBest ? state.best.lap : null;
      const lead = [RACE_FLAG, ...(positionCall ? [positionCall] : [])];
      const normal = [...lead, recovered ? RACE_FINISH_RECOVERY : RACE_WELL_DONE];
      const bestClosing = finalBest
        ? [RACE_BEST_FINAL_LAP]
        : previousBest !== null && previousBest >= 1 && previousBest <= MAX_RECORDED_LAP_NUMBER
          ? [RACE_BEST_LAP_PREFIX, lapNumberSegment(previousBest)]
          : [];
      const utterance: RadioUtterance = bestClosing.length ? [...lead, ...bestClosing] : normal;
      return [
        {
          key: 'result',
          label: utterance.join(' '),
          utterance,
          alternatives: [
            ...(finalBest ? [[...lead, RACE_BEST_LAP_NOW]] : []),
            ...(bestClosing.length ? [normal] : []),
            ...(positionCall ? [lead] : []),
            RACE_FLAG,
          ],
          evidence: {
            attempt: race.startedAt,
            position,
            recovered,
            crossedAt: finish.at,
            bestLap: finalBest ? race.totalLaps : previousBest,
          },
          urgent: true,
          importance: 'protected',
        },
      ];
    }

    if (state.greeted || frame.stint?.inPits || frame.pitTyreChange) return [];
    const beforeLine = frame.lap.lap <= 0 && t - race.startedAt < GREETING_WINDOW_MS;
    const atLine =
      frame.lap.lap === 1 &&
      frame.lap.currentLapMs <= START_LINE_WINDOW_MS &&
      (ctx.lineCrossed || (frame.lap.currentLapValid && t - race.startedAt < GREETING_WINDOW_MS));
    if (!beforeLine && !atLine) return [];
    const length = frame.track?.lengthM;
    const distance = frame.distanceM;
    const toLineMs =
      beforeLine && length && distance !== null && frame.car.speedKmh >= 30
        ? ((length - distance) * 3600) / frame.car.speedKmh
        : Infinity;
    const greeting =
      toLineMs >= (ctx.utteranceMs(RACE_HELLO) ?? Infinity) + ctx.outputLatencyMs
        ? RACE_HELLO
        : RADIO_HELLO;
    return [
      {
        key: 'start',
        utterance: greeting,
        label: greeting,
        evidence: { attempt: race.startedAt },
        priority: 'strategy',
      },
    ];
  },
  delivered(candidate, state, _ctx, outcome) {
    if (outcome !== 'spoken') return;
    if (candidate.key === 'result') state.closed = true;
    else state.greeted = true;
  },
};
