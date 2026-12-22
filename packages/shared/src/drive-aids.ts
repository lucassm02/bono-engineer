/**
 * Aids read from the metrics of a reference lap (spec 25): where to lift before braking to save
 * fuel, and the points the audio ghost beeps at. Pure.
 */

import type { CornerMetrics } from './analysis.ts';

// ------------------------------------------------------------------------------- fuel saving

/** Share of a lap at full throttle, to turn litres per lap into litres per second. */
export const FULL_THROTTLE_SHARE = 0.65;
/** Deceleration of lifting off at speed (drag and engine braking), m/s². */
export const COAST_DECEL = 4;
/** Below this approach speed lifting saves little and costs a lot. */
export const LIFT_MIN_SPEED_KMH = 150;
export const LIFT_STEP_M = 50;
export const LIFT_MAX_M = 150;

export interface LiftZone {
  cornerId: string;
  /** Metres before the usual braking point. */
  liftM: number;
}

export interface LiftPlan {
  zones: LiftZone[];
  savedL: number;
  costMs: number;
  /** False when even the longest lifts do not reach the target. */
  enough: boolean;
}

type FuelMetrics = Pick<CornerMetrics, 'cornerId' | 'brakePointM' | 'entrySpeedKmh' | 'peakBrake'>;

/**
 * Lifts that save `targetL` per lap at the least time: fast braking zones first, 50 m at a time.
 * An estimate from a simple model (constant burn at full throttle, constant deceleration while
 * coasting), not a measurement. Null without braking zones fast enough or a known consumption.
 */
export function liftAndCoast(
  metrics: readonly FuelMetrics[],
  perLapL: number,
  lapMs: number,
  targetL: number,
): LiftPlan | null {
  if (!(perLapL > 0) || !(lapMs > 0) || !(targetL > 0)) return null;
  const burnPerS = perLapL / ((lapMs / 1000) * FULL_THROTTLE_SHARE);
  const fast = metrics.flatMap((m) =>
    m.brakePointM !== null &&
    (m.peakBrake ?? 0) >= 0.5 &&
    (m.entrySpeedKmh ?? 0) >= LIFT_MIN_SPEED_KMH
      ? [{ cornerId: m.cornerId, v: m.entrySpeedKmh! / 3.6, liftM: 0 }]
      : [],
  );
  if (fast.length === 0) return null;

  const saved = (z: (typeof fast)[number]) => (burnPerS * z.liftM) / z.v;
  const costS = (v: number, d: number) => (COAST_DECEL * d * d) / (2 * v ** 3);
  let total = 0;
  while (total < targetL - 1e-9) {
    // the next 50 m that buy the most fuel per second lost
    let pick: (typeof fast)[number] | null = null;
    let worth = 0;
    for (const z of fast) {
      if (z.liftM >= LIFT_MAX_M) continue;
      const fuel = (burnPerS * LIFT_STEP_M) / z.v;
      const lost = costS(z.v, z.liftM + LIFT_STEP_M) - costS(z.v, z.liftM);
      if (fuel / lost > worth) {
        worth = fuel / lost;
        pick = z;
      }
    }
    if (!pick) break;
    total -= saved(pick);
    pick.liftM += LIFT_STEP_M;
    total += saved(pick);
  }

  const used = fast.filter((z) => z.liftM > 0);
  return {
    zones: used.map(({ cornerId, liftM }) => ({ cornerId, liftM })),
    savedL: total,
    costMs: Math.round(used.reduce((a, z) => a + costS(z.v, z.liftM) * 1000, 0)),
    enough: total >= targetL - 1e-9,
  };
}

// ------------------------------------------------------------------------------- audio ghost

export type GhostCueKind = 'brake' | 'release' | 'throttle';

export interface GhostCue {
  atM: number;
  kind: GhostCueKind;
}

type GhostMetrics = Pick<CornerMetrics, 'brakePointM' | 'brakeReleaseM' | 'throttlePickupM'>;

/** The braking, release and throttle points of the reference lap, in lap order. */
export function ghostCues(metrics: readonly GhostMetrics[]): GhostCue[] {
  const cues: GhostCue[] = [];
  for (const m of metrics) {
    const points: [GhostCueKind, number | null][] = [
      ['brake', m.brakePointM],
      ['release', m.brakeReleaseM],
      ['throttle', m.throttlePickupM],
    ];
    for (const [kind, atM] of points) if (atM !== null) cues.push({ atM, kind });
  }
  return cues.sort((a, b) => a.atM - b.atM);
}

/** A jump longer than this between two readings is not driving (restart, pits, lost packets). */
const MAX_STEP_M = 100;

/**
 * The cues to sound now: those the car reached between the last reading and this one, `leadM`
 * ahead so the beep is heard on time.
 */
export function dueCues(
  cues: readonly GhostCue[],
  prevM: number | null,
  nowM: number,
  leadM: number,
): GhostCue[] {
  if (prevM === null || nowM <= prevM || nowM - prevM > MAX_STEP_M) return [];
  return cues.filter((c) => c.atM > prevM + leadM && c.atM <= nowM + leadM);
}
