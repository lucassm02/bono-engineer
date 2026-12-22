/**
 * The running qualifying rehearsal (spec 25). Outside React so it goes on while the driver is on
 * the live screens; the finished runs are kept on this device for the Daily preparation.
 */

import { type QualiSim, qualiBest, qualiStep, startQuali } from '@gt7/shared';
import { useSyncExternalStore } from 'react';
import { live } from '../live/liveStore.ts';
import { playEngineerVoice, useEngineer } from '../state/engineer.ts';
import { loadString, saveString } from './storage.ts';

const KEY = 'bono.quali';
const TICK_MS = 100;
const KEPT_RUNS = 50;

export interface QualiRun {
  trackId: string;
  carCode: number;
  at: number;
  bestMs: number | null;
}

export function qualiRuns(): QualiRun[] {
  try {
    return JSON.parse(loadString(KEY) ?? '[]') as QualiRun[];
  } catch {
    return [];
  }
}

let sim: QualiSim | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
/** Validity of the lap being driven, as last seen before it closes. */
let valid = true;
const listeners = new Set<() => void>();

const emit = () => {
  for (const l of listeners) l();
};

/** Only lines the voice pack already has. */
function say(line: string): void {
  if (useEngineer.getState().enabled) playEngineerVoice(line);
}

function tick(): void {
  const frame = live.frame;
  if (!sim || frame?.state !== 'onTrack') return;
  if (frame.lap.lap === sim.lap) {
    valid = frame.lap.currentLapValid !== false;
    return;
  }
  const before = qualiBest(sim);
  const next = qualiStep(sim, frame.lap.lap, frame.lap.lastLapMs, valid);
  valid = true;
  sim = next;
  if (next) {
    const best = qualiBest(next);
    if (next.phase === 'fly2') say('Última volta.');
    else if (best !== null && best !== before) say('Boa volta.');
    if (next.phase === 'done') {
      clearInterval(timer);
      if (frame.track?.id && frame.car.carCode) {
        const run = {
          trackId: frame.track.id,
          carCode: frame.car.carCode,
          at: Date.now(),
          bestMs: best,
        };
        saveString(KEY, JSON.stringify([run, ...qualiRuns()].slice(0, KEPT_RUNS)));
      }
    }
  }
  emit();
}

/** Starts on the lap being driven, which becomes the out lap; false when not on track. */
export function beginQuali(): boolean {
  const frame = live.frame;
  if (frame?.state !== 'onTrack') return false;
  clearInterval(timer);
  sim = startQuali(frame.lap.lap);
  valid = true;
  timer = setInterval(tick, TICK_MS);
  say('Pneus frios. Aqueça progressivamente.');
  emit();
  return true;
}

export function endQuali(): void {
  clearInterval(timer);
  sim = null;
  emit();
}

export function useQuali(): QualiSim | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sim,
  );
}
