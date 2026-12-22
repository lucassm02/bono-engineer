/**
 * Brake technique meters (spec 22): pure functions from 60 Hz pedal samples to metrics.
 * The input is always the driver's pedal (`brake`), never the actuated `brakeRaw`.
 */
import { BRAKE_ON_THRESHOLD } from '@gt7/shared';

export const PACKET_HZ = 60;

export interface BrakeSample {
  /** Time in 1/60 s ticks (the packet id). */
  tick: number;
  /** Pedal 0..1. */
  brake: number;
  /** Steering wheel angle in rad, when the packet has it. */
  steering?: number | null;
}

export interface BrakeApplication {
  startTick: number;
  durationS: number;
  /** Highest 100 ms average. */
  peak: number;
  /** Median of the held part (first to last sample at 90% of the peak or more). */
  sustained: number;
  /** How long the pedal stayed around the peak. */
  heldS: number;
  /** From the first touch to 95% of the peak. */
  timeToPeakS: number;
  /** From leaving the peak to the end of the braking. */
  releaseS: number;
  /** Biggest fall in 100 ms during the release, as a fraction of the peak. */
  maxDrop: number;
  /** Sum of the rises during the release, as a fraction of the peak. */
  reapply: number;
  /** Time braking with the wheel turned; null without steering data. */
  trailS: number | null;
}

const ticks = (ms: number) => Math.round((ms / 1000) * PACKET_HZ);
const MEDIAN_SAMPLES = 5;
const END_HOLD = ticks(150);
const MIN_APPLICATION = ticks(250);
const WINDOW_100MS = ticks(100);
/** A longer hole in the packet ids ends the braking: it cannot be measured. */
const MAX_GAP = ticks(100);
/** Below this much wheel angle the car is going straight. */
const STRAIGHT_RAD = 0.1;
/** Same share of the maximum wheel angle that `metrics.ts` uses for trail braking. */
const TURNED_FRACTION = 0.25;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function smooth(samples: readonly BrakeSample[]): number[] {
  const half = MEDIAN_SAMPLES >> 1;
  return samples.map((_, i) =>
    median(samples.slice(Math.max(0, i - half), i + half + 1).map((s) => s.brake)),
  );
}

function measure(samples: readonly BrakeSample[], p: readonly number[]): BrakeApplication {
  const n = p.length;
  const size = Math.min(WINDOW_100MS, n);
  let peak = 0;
  for (let i = 0; i + size <= n; i++) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += p[j]!;
    peak = Math.max(peak, sum / size);
  }
  const first = p.findIndex((v) => v >= 0.9 * peak);
  const last = p.findLastIndex((v) => v >= 0.9 * peak);
  const reached = p.findIndex((v) => v >= 0.95 * peak);
  let maxDrop = 0;
  let reapply = 0;
  for (let i = last + 1; i < n; i++) {
    const before = p[Math.max(last, i - WINDOW_100MS)]!;
    maxDrop = Math.max(maxDrop, before - p[i]!);
    reapply += Math.max(0, p[i]! - p[i - 1]!);
  }

  let trailS: number | null = null;
  if (samples.every((s) => typeof s.steering === 'number')) {
    const wheel = samples.map((s) => Math.abs(s.steering as number));
    const max = wheel.reduce((m, v) => Math.max(m, v), 0);
    const turned = Math.max(STRAIGHT_RAD, max * TURNED_FRACTION);
    trailS = wheel.filter((v, i) => v >= turned && p[i]! >= BRAKE_ON_THRESHOLD).length / PACKET_HZ;
  }

  return {
    startTick: samples[0]!.tick,
    durationS: n / PACKET_HZ,
    peak,
    sustained: median(p.slice(first, last + 1)),
    heldS: (last - first + 1) / PACKET_HZ,
    timeToPeakS: reached / PACKET_HZ,
    releaseS: (n - 1 - last) / PACKET_HZ,
    maxDrop: peak > 0 ? maxDrop / peak : 0,
    reapply: peak > 0 ? reapply / peak : 0,
    trailS,
  };
}

/** Splits a stream of samples into brakings and measures each one. */
export function measureBrakeApplications(samples: readonly BrakeSample[]): BrakeApplication[] {
  const out: BrakeApplication[] = [];
  const p = smooth(samples);
  let start = -1;
  let lastOn = -1;
  const close = () => {
    if (start >= 0 && lastOn - start + 1 >= MIN_APPLICATION) {
      out.push(measure(samples.slice(start, lastOn + 1), p.slice(start, lastOn + 1)));
    }
    start = -1;
  };
  for (let i = 0; i < samples.length; i++) {
    const gap = i > 0 ? samples[i]!.tick - samples[i - 1]!.tick : 1;
    if (gap > MAX_GAP || gap < 0) close();
    if (p[i]! >= BRAKE_ON_THRESHOLD) {
      if (start < 0) start = i;
      lastOn = i;
    } else if (start >= 0 && i - lastOn >= END_HOLD) {
      close();
    }
  }
  close();
  return out;
}
