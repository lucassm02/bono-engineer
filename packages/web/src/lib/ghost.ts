/**
 * Audio ghost (spec 25): beeps where the reference lap brakes, lets go of the brake and gets back
 * on the throttle. Runs outside React so it keeps going on any screen.
 */

import { dueCues, type GhostCue, type GhostCueKind, ghostCues } from '@gt7/shared';
import { useSyncExternalStore } from 'react';
import { live } from '../live/liveStore.ts';
import { referenceMetrics } from './referenceMetrics.ts';

const TICK_MS = 20;
const STALE_MS = 450;
/** Pitch (Hz) and length (s): high and long to brake, low to release, two short to accelerate. */
const TONES: Record<GhostCueKind, { hz: number; s: number; times: number }> = {
  brake: { hz: 990, s: 0.16, times: 1 },
  release: { hz: 520, s: 0.1, times: 1 },
  throttle: { hz: 740, s: 0.06, times: 2 },
};

let context: AudioContext | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let cues: GhostCue[] = [];
let loadedFor = '';
let prevM: number | null = null;
const listeners = new Set<() => void>();

export function beep(kind: GhostCueKind): void {
  if (!context) return;
  const { hz, s, times } = TONES[kind];
  for (let i = 0; i < times; i++) {
    const at = context.currentTime + i * s * 1.8;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + s);
    osc.connect(gain).connect(context.destination);
    osc.start(at);
    osc.stop(at + s);
  }
}

function tick(): void {
  const frame = live.frame;
  if (frame?.state !== 'onTrack' || performance.now() - live.receivedAt > STALE_MS) {
    prevM = null;
    return;
  }
  const trackId = frame.track?.id;
  const car = frame.car.carCode;
  if (!trackId || !car) return;
  const key = `${trackId}:${car}`;
  if (key !== loadedFor) {
    loadedFor = key;
    cues = [];
    referenceMetrics(trackId, car)
      .then((metrics) => {
        if (loadedFor === key) cues = ghostCues(metrics);
      })
      // asked again on the next start
      .catch(() => {});
  }
  const nowM = frame.distanceM;
  if (nowM === null) return;
  const latencyS = (context?.baseLatency ?? 0) + (context?.outputLatency ?? 0);
  const leadM = (frame.car.speedKmh / 3.6) * latencyS;
  for (const cue of dueCues(cues, prevM, nowM, leadM)) beep(cue.kind);
  prevM = nowM;
}

/** Call from a click: browsers only open audio on a gesture. */
export function setGhost(on: boolean): void {
  clearInterval(timer);
  timer = undefined;
  loadedFor = '';
  prevM = null;
  if (on) {
    context ??= new AudioContext({ latencyHint: 'interactive' });
    void context.resume();
    timer = setInterval(tick, TICK_MS);
  }
  for (const l of listeners) l();
}

export function useGhost(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => timer !== undefined,
  );
}
