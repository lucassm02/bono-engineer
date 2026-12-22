/**
 * Turning and exit meters of one corner pass (spec 24): pure functions over 60 Hz samples.
 */
import type { BrakeSample } from './brake.ts';
import { PACKET_HZ } from './brake.ts';

export interface CornerSample extends BrakeSample {
  /** Pedal 0..1, the driver's when the packet has it. */
  throttle: number;
}

/** Change of wheel angle (rad) that counts as a new movement; the same swing `metrics.ts` uses. */
const SWING_RAD = 0.15;
/** Under this much wheel the car was never really turned. */
const MIN_TURN_RAD = 0.1;
/** Turn-in: the wheel past this share of the most it turned in the pass. */
const TURNED_FRACTION = 0.25;
const GAS_ON = 0.2;
const PEDAL_OFF = 0.05;
const PICKUP = 0.1;
const WINDOW = Math.round(0.1 * PACKET_HZ);
/** Wheel growth over 100 ms (rad) that is more than holding it. */
const MORE_WHEEL_RAD = 0.03;
/** How far from the apex the most turned wheel of the corner is looked for (m). */
const APEX_ZONE_M = 60;

const wheelOf = (s: CornerSample) => Math.abs(s.steering ?? 0);

/** Shortest signed distance on the loop from `to` to `at`: negative = before it. */
const past = (at: number, to: number, lengthM: number) => {
  const half = lengthM / 2;
  return ((((at - to + half) % lengthM) + lengthM) % lengthM) - half;
};

export interface CornerGeometry {
  apexM: number;
  lengthM: number;
}

/**
 * Where this corner's turn begins: the last time the wheel was nearly straight before the most it
 * turned around the apex. Steering left over from the corner before does not count. -1 without
 * steering or when the wheel was never turned.
 */
function turnInAt(samples: readonly CornerSample[], corner: CornerGeometry): number {
  if (!samples.every((s) => typeof s.steering === 'number')) return -1;
  let most = 0;
  let at = -1;
  samples.forEach((s, i) => {
    if (typeof s.distanceM !== 'number') return;
    if (Math.abs(past(s.distanceM, corner.apexM, corner.lengthM)) > APEX_ZONE_M) return;
    if (wheelOf(s) > most) {
      most = wheelOf(s);
      at = i;
    }
  });
  if (most < MIN_TURN_RAD) return -1;
  while (at > 0 && wheelOf(samples[at - 1]!) >= most * TURNED_FRACTION) at--;
  return at;
}

/**
 * How many times the wheel changed direction between turn-in and the apex (0 = one movement).
 * Null without steering or when the wheel was never turned.
 */
export function entryCorrections(
  samples: readonly CornerSample[],
  corner: CornerGeometry,
): number | null {
  const turnIn = turnInAt(samples, corner);
  if (turnIn < 0) return null;
  let changes = 0;
  let turning = 1;
  let mark = wheelOf(samples[turnIn]!);
  for (const s of samples.slice(turnIn)) {
    if (typeof s.distanceM === 'number' && past(s.distanceM, corner.apexM, corner.lengthM) > 0) {
      break;
    }
    const wheel = wheelOf(s);
    if ((wheel - mark) * turning > 0) mark = wheel;
    else if (Math.abs(wheel - mark) >= SWING_RAD) {
      changes++;
      turning = -turning;
      mark = wheel;
    }
  }
  return changes;
}

/** Seconds adding wheel with the throttle open, from turn-in on. Null without a turn. */
export function wheelOnGasS(
  samples: readonly CornerSample[],
  corner: CornerGeometry,
): number | null {
  const turnIn = turnInAt(samples, corner);
  if (turnIn < 0) return null;
  let n = 0;
  for (let i = Math.max(WINDOW, turnIn + WINDOW); i < samples.length; i++) {
    const s = samples[i]!;
    if (s.throttle > GAS_ON && wheelOf(s) - wheelOf(samples[i - WINDOW]!) > MORE_WHEEL_RAD) n++;
  }
  return n / PACKET_HZ;
}

/** First sample back on the throttle after the braking; -1 when there is none. */
function pickupAfter(samples: readonly CornerSample[], from: number): number {
  for (let i = from; i < samples.length; i++) {
    if (samples[i]!.throttle >= PICKUP && samples[i]!.brake < PEDAL_OFF) return i;
  }
  return -1;
}

/** The last braking sample of the pass; -1 without braking. */
const lastBraking = (samples: readonly CornerSample[]) =>
  samples.findLastIndex((s) => s.brake >= PICKUP);

/** Seconds on neither pedal between the braking and the throttle. Null without one of them. */
export function coastS(samples: readonly CornerSample[]): number | null {
  const braked = lastBraking(samples);
  if (braked < 0) return null;
  const pickup = pickupAfter(samples, braked + 1);
  if (pickup < 0) return null;
  let n = 0;
  for (let i = braked + 1; i < pickup; i++) {
    const s = samples[i]!;
    if (s.throttle < PEDAL_OFF && s.brake < PEDAL_OFF) n++;
  }
  return n / PACKET_HZ;
}

export interface ThrottleRamp {
  /** Biggest fall below the most already given. */
  maxDrop: number;
  /** Biggest rise within 100 ms. */
  maxJump: number;
}

/** How the throttle was opened from the pickup on. Null when it never came back. */
export function throttleRamp(samples: readonly CornerSample[]): ThrottleRamp | null {
  const from = pickupAfter(samples, lastBraking(samples) + 1);
  if (from < 0) return null;
  let most = 0;
  let maxDrop = 0;
  let maxJump = 0;
  for (let i = from; i < samples.length; i++) {
    const gas = samples[i]!.throttle;
    most = Math.max(most, gas);
    maxDrop = Math.max(maxDrop, most - gas);
    maxJump = Math.max(maxJump, gas - samples[Math.max(0, i - WINDOW)]!.throttle);
  }
  return { maxDrop, maxJump };
}
