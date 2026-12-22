import { describe, expect, it } from 'vitest';
import { dueCues, ghostCues, liftAndCoast } from './drive-aids.ts';

const corner = (cornerId: string, entrySpeedKmh: number) => ({
  cornerId,
  brakePointM: 500,
  entrySpeedKmh,
  peakBrake: 0.9,
});

describe('liftAndCoast', () => {
  const metrics = [corner('T1', 300), corner('T2', 180), corner('T3', 100)];

  it('lifts at the fastest zone first and leaves slow ones out', () => {
    const plan = liftAndCoast(metrics, 3, 90_000, 0.02)!;
    expect(plan.zones).toEqual([{ cornerId: 'T1', liftM: 50 }]);
    expect(plan.enough).toBe(true);
    expect(plan.costMs).toBeGreaterThan(0);
  });

  it('says when the target is out of reach, and nothing without consumption', () => {
    const plan = liftAndCoast(metrics, 3, 90_000, 5)!;
    expect(plan.enough).toBe(false);
    expect(plan.zones.map((z) => z.liftM)).toEqual([150, 150]);
    expect(liftAndCoast(metrics, 0, 90_000, 0.1)).toBeNull();
  });
});

describe('audio ghost', () => {
  const cues = ghostCues([{ brakePointM: 100, brakeReleaseM: 150, throttlePickupM: null }]);

  it('sounds each point once, ahead by the lead', () => {
    expect(cues.map((c) => c.kind)).toEqual(['brake', 'release']);
    expect(dueCues(cues, 85, 92, 10).map((c) => c.kind)).toEqual(['brake']);
    expect(dueCues(cues, 92, 99, 10)).toEqual([]);
  });

  it('stays quiet on the first reading and on jumps', () => {
    expect(dueCues(cues, null, 100, 0)).toEqual([]);
    expect(dueCues(cues, 10, 900, 0)).toEqual([]);
    expect(dueCues(cues, 900, 10, 0)).toEqual([]);
  });
});
