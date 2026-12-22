import { describe, expect, it } from 'vitest';
import {
  type CornerSample,
  coastS,
  entryCorrections,
  throttleRamp,
  wheelOnGasS,
} from './corner.ts';

const corner = { apexM: 100, lengthM: 3000 };

/** 1 m per tick from 0 m; braking to 70 m, throttle from 130 m. */
const pass = (
  wheel: (m: number) => number,
  gas = (m: number) => Math.min(1, Math.max(0, (m - 129) / 40)),
): CornerSample[] =>
  Array.from({ length: 220 }, (_, i) => ({
    tick: i,
    distanceM: i,
    brake: i < 70 ? 0.8 : 0,
    throttle: gas(i),
    steering: wheel(i),
  }));

const clean = (m: number) => (m < 60 ? 0 : m < 100 ? (m - 60) / 40 : Math.max(0, (160 - m) / 60));

describe('corner meters', () => {
  it('counts no correction on one movement, ignoring the corner before', () => {
    expect(entryCorrections(pass(clean), corner)).toBe(0);
    const before = (m: number) => (m < 40 ? 0.5 - Math.abs(m - 20) / 40 : clean(m));
    expect(entryCorrections(pass(before), corner)).toBe(0);
  });

  it('counts each change of direction on the way to the apex', () => {
    const saw = (m: number) => (m >= 85 && m < 92 ? 0.3 : clean(m));
    expect(entryCorrections(pass(saw), corner)).toBeGreaterThan(0);
    expect(
      entryCorrections(
        pass(() => 0),
        corner,
      ),
    ).toBeNull();
  });

  it('times wheel added on the throttle, the coast and the ramp', () => {
    expect(wheelOnGasS(pass(clean), corner)).toBe(0);
    const tighter = (m: number) => (m < 130 ? clean(m) : 1 + (m - 130) / 100);
    expect(wheelOnGasS(pass(tighter), corner)).toBeGreaterThan(0.5);
    // 70 to 133 m with neither pedal
    expect(coastS(pass(clean))).toBeCloseTo(63 / 60, 1);
    expect(throttleRamp(pass(clean))).toMatchObject({ maxDrop: 0 });
    const lifted = pass(clean, (m) => (m < 130 ? 0 : m > 160 && m < 180 ? 0.2 : 1));
    expect(throttleRamp(lifted)).toEqual({ maxDrop: 0.8, maxJump: 1 });
  });
});
