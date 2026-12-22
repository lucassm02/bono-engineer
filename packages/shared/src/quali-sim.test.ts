import { describe, expect, it } from 'vitest';
import { qualiBest, qualiStep, startQuali } from './quali-sim.ts';

describe('qualifying rehearsal', () => {
  it('goes out lap, two flying laps and back, keeping the flying times', () => {
    let sim = startQuali(3);
    sim = qualiStep(sim, 3, null, true)!;
    expect(sim.phase).toBe('out');
    sim = qualiStep(sim, 4, 120_000, true)!;
    sim = qualiStep(sim, 5, 90_000, true)!;
    sim = qualiStep(sim, 6, 89_000, false)!;
    expect(sim).toMatchObject({ phase: 'in', times: [90_000, null] });
    sim = qualiStep(sim, 7, 130_000, true)!;
    expect(sim.phase).toBe('done');
    expect(qualiBest(sim)).toBe(90_000);
  });

  it('ends when the lap counter jumps', () => {
    expect(qualiStep(startQuali(5), 1, null, true)).toBeNull();
  });
});
