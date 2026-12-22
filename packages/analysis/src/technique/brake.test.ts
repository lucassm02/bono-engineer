import { describe, expect, it } from 'vitest';
import { type BrakeSample, measureBrakeApplications } from './brake.ts';

/** Builds samples from [ticks, from, to] linear segments. */
function pedal(...segments: [number, number, number][]): BrakeSample[] {
  const out: BrakeSample[] = [];
  for (const [n, from, to] of segments) {
    for (let i = 0; i < n; i++) {
      out.push({ tick: out.length, brake: from + ((to - from) * (i + 1)) / n });
    }
  }
  return out;
}

describe('measureBrakeApplications', () => {
  it('measures the peak and the held level of one braking', () => {
    const [a, ...rest] = measureBrakeApplications(
      pedal([10, 0, 0], [6, 0, 0.44], [40, 0.44, 0.44], [30, 0.44, 0], [20, 0, 0]),
    );
    expect(rest).toEqual([]);
    expect(a!.peak).toBeCloseTo(0.44, 2);
    expect(a!.sustained).toBeCloseTo(0.44, 2);
    expect(a!.maxDrop).toBeLessThan(0.3);
    expect(a!.trailS).toBeNull();
  });

  it('ignores a one frame spike', () => {
    const samples = pedal([30, 0.5, 0.5], [1, 1, 1], [30, 0.5, 0.5]);
    expect(measureBrakeApplications(samples)[0]!.peak).toBeCloseTo(0.5, 2);
  });

  it('tells a dumped pedal from a gradual release', () => {
    const [dumped] = measureBrakeApplications(pedal([40, 0.8, 0.8], [4, 0.8, 0], [20, 0, 0]));
    const [eased] = measureBrakeApplications(pedal([40, 0.8, 0.8], [48, 0.8, 0], [20, 0, 0]));
    expect(dumped!.maxDrop).toBeGreaterThan(0.6);
    expect(eased!.maxDrop).toBeLessThan(0.2);
  });

  it('ends a braking at a packet gap and drops touches', () => {
    const before = pedal([30, 0.6, 0.6]);
    const after = before.map((s) => ({ ...s, tick: s.tick + 100 }));
    expect(measureBrakeApplications([...before, ...after])).toHaveLength(2);
    expect(measureBrakeApplications(pedal([8, 0.6, 0.6], [20, 0, 0]))).toEqual([]);
  });

  it('counts the braking done with the wheel turned', () => {
    const samples = pedal([60, 0.6, 0.6]).map((s, i) => ({ ...s, steering: i < 30 ? 0 : 1 }));
    expect(measureBrakeApplications(samples)[0]!.trailS).toBeCloseTo(0.5, 2);
  });
});
