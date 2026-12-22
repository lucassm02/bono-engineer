import { describe, expect, it } from 'vitest';
import { LessonRunner, type LessonSample } from './lesson-runner.ts';

const base: LessonSample = {
  tick: 0,
  brake: 0,
  steering: 0,
  distanceM: null,
  speedKmh: 180,
  lateralG: 0,
  driving: true,
  at: 0,
};

/** Feeds samples one tick apart and returns the attempts they finished. */
function driver(runner: LessonRunner) {
  let tick = 0;
  return (n: number, patch: Partial<LessonSample> | ((i: number) => Partial<LessonSample>)) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const p = typeof patch === 'function' ? patch(i) : patch;
      const a = runner.step({ ...base, ...p, tick: tick++ });
      if (a) out.push(a);
    }
    return out;
  };
}

describe('LessonRunner on the straight', () => {
  const create = () =>
    new LessonRunner({
      exercise: 'brakeStep',
      equipment: 'wheel',
      startedAt: 0,
      reps: 2,
      random: () => 0,
    });

  it('judges the held pedal and moves to another target', () => {
    const runner = create();
    const feed = driver(runner);
    feed(5, {});
    expect(runner.target).toBe(20);
    feed(60, { brake: 0.22 });
    const [first] = feed(20, {});
    expect(first).toMatchObject({ target: 20, measured: 22, verdict: 'hit' });
    feed(200, {});
    expect(runner.target).toBe(50);
    feed(60, { brake: 0.34 });
    expect(feed(20, {})[0]).toMatchObject({ target: 50, verdict: 'low' });
    expect(runner.phase).toBe('done');
  });

  it('asks the same target again after a short or paused braking', () => {
    const runner = create();
    const feed = driver(runner);
    feed(5, {});
    feed(18, { brake: 0.2 });
    expect(feed(20, {})[0]?.voidReason).toBe('short');
    feed(200, {});
    feed(30, { brake: 0.2 });
    expect(feed(1, { driving: false })[0]?.voidReason).toBe('interrupted');
    expect(runner.target).toBe(20);
  });

  it('does not ask while slow or cornering', () => {
    const runner = create();
    const feed = driver(runner);
    feed(30, { speedKmh: 80 });
    feed(30, { lateralG: 1 });
    expect(runner.phase).toBe('waiting');
  });
});

describe('LessonRunner in a corner', () => {
  const corner = { id: 'T1', name: null, entryM: 500, apexM: 560, exitM: 620 };
  /** 1 m per tick from 200 m to past the exit, braking from 420 m to `end`. */
  const pass = (end: number) => (i: number) => {
    const distanceM = 200 + i;
    const brake =
      distanceM < 420 || distanceM >= end
        ? 0
        : distanceM < 470
          ? 0.8
          : 0.8 * (1 - (distanceM - 470) / (end - 470));
    return { distanceM, brake, steering: distanceM >= 490 ? 1 : 0, speedKmh: 120 };
  };

  it('judges the peak of the pass', () => {
    const runner = new LessonRunner({
      exercise: 'brakePeak',
      equipment: 'wheel',
      startedAt: 0,
      corner,
      lengthM: 3000,
      target: 80,
    });
    expect(driver(runner)(450, pass(555))).toEqual([
      expect.objectContaining({ target: 80, measured: 80, verdict: 'hit' }),
    ]);
  });

  it.each([
    [555, 'good'],
    [480, 'early'],
    [590, 'long'],
  ])('grades a release ending at %i m as %s', (end, grade) => {
    const runner = new LessonRunner({
      exercise: 'brakeRelease',
      equipment: 'wheel',
      startedAt: 0,
      corner,
      lengthM: 3000,
    });
    expect(driver(runner)(450, pass(end))[0]?.verdict).toBe(grade);
  });
});

describe('LessonRunner drills of the learning trail', () => {
  const corner = { id: 'T1', name: null, entryM: 500, apexM: 560, exitM: 620 };
  const where = { equipment: 'wheel', startedAt: 0, corner, lengthM: 3000 } as const;
  /** 1 m per tick; the pedal climbs over `ramp` ticks from `from` m to 470 m. */
  const pass =
    (from: number, ramp = 6, turnAt = 490) =>
    (i: number) => {
      const distanceM = 200 + i;
      const brake =
        distanceM < from || distanceM >= 470 ? 0 : 0.8 * Math.min(1, (distanceM - from + 1) / ramp);
      return { distanceM, brake, steering: distanceM >= turnAt ? 1 : 0, speedKmh: 120 };
    };
  /** Drives laps, leaving the corner behind between them. */
  const laps = (runner: LessonRunner, ...passes: ReturnType<typeof pass>[]) => {
    const feed = driver(runner);
    return passes.flatMap((p) => [...feed(450, p), ...feed(200, { distanceM: 1500 })]);
  };

  it('marks the first braking point and measures the next ones against it', () => {
    const runner = new LessonRunner({ ...where, exercise: 'brakeSpot', reps: 2 });
    const [mark, same, late] = laps(runner, pass(420), pass(422), pass(440));
    expect(mark).toMatchObject({ verdict: 'mark' });
    expect(same).toMatchObject({ verdict: 'hit', value: 2, strict: true });
    expect(late).toMatchObject({ verdict: 'later', value: 20, strict: false });
    // the mark does not count towards the end
    expect(runner.phase).toBe('done');
  });

  it('times the way up to the peak', () => {
    const runner = new LessonRunner({ ...where, exercise: 'brakeQuick', usual: 80 });
    const [quick, slow] = laps(runner, pass(400, 6), pass(400, 45));
    expect(quick).toMatchObject({ verdict: 'hit', strict: true });
    expect(slow).toMatchObject({ verdict: 'slow', strict: false });
  });

  it('looks at the wheel when the pedal peaks', () => {
    const runner = new LessonRunner({ ...where, exercise: 'brakeStraight' });
    const [straight, turned] = laps(runner, pass(420), pass(420, 6, 410));
    expect(straight).toMatchObject({ verdict: 'hit', value: 0 });
    expect(turned).toMatchObject({ verdict: 'turning', value: 1 });
  });
});
