import { describe, expect, it } from 'vitest';
import {
  brakeVerdict,
  type LessonAttempt,
  lessonLevel,
  lessonScore,
  lessonTolerance,
  nextStepTarget,
  peakTarget,
  type ReleaseFacts,
  releaseGrade,
  sequenceFrom,
} from './lesson.ts';

const tol = lessonTolerance('wheel', 1);
const attempt = (target: number, measured: number, n = 1): LessonAttempt => ({
  n,
  target,
  measured,
  verdict: brakeVerdict(target, measured, tol),
  voidReason: null,
});

describe('lessons', () => {
  it('judges the pedal against the target', () => {
    expect(brakeVerdict(60, 58, tol)).toBe('hit');
    expect(brakeVerdict(60, 47, tol)).toBe('near-low');
    expect(brakeVerdict(60, 44, tol)).toBe('low');
    expect(brakeVerdict(60, 73, tol)).toBe('near-high');
    expect(brakeVerdict(100, 97, tol)).toBe('hit');
    expect(brakeVerdict(100, 90, tol)).toBe('near-low');
  });

  it('tightens after three hits and loosens after three misses, within 1..3', () => {
    const hit = attempt(50, 50);
    const miss = attempt(50, 10);
    const voided: LessonAttempt = { ...miss, verdict: null, voidReason: 'packets' };
    expect(lessonLevel([hit, hit, voided, hit])).toBe(2);
    expect(lessonLevel(Array(12).fill(hit))).toBe(3);
    expect(lessonLevel([hit, hit, hit, miss, miss, miss])).toBe(1);
    expect(lessonLevel([miss, miss, miss])).toBe(1);
  });

  it('scores error, bias and trend', () => {
    const s = lessonScore([60, 70, 68, 62].map((m, i) => attempt(50, m, i + 1)));
    expect(s.meanError).toBe(15);
    expect(s.bias).toBe(15);
    expect(s.best?.measured).toBe(60);
    expect(s.hits).toBe(1);
    expect(s.trend).toBeCloseTo(0.67, 1);
  });

  it('asks every step once, then the worst one, never twice in a row', () => {
    const done: LessonAttempt[] = [];
    for (let i = 0; i < 4; i++) {
      const t = nextStepTarget(done, () => 0);
      done.push(attempt(t, t === 50 ? 20 : t, i + 1));
    }
    expect(new Set(done.map((a) => a.target)).size).toBe(4);
    expect(nextStepTarget(done, () => 0)).toBe(50);
  });

  it('keeps the corner target close to the usual peak', () => {
    expect(peakTarget(40, 82)).toBe(80);
    expect(peakTarget(90, 82)).toBe(90);
    expect(peakTarget(120, 95)).toBe(100);
    expect(peakTarget(50, 20)).toBeNull();
  });

  it('grades the release', () => {
    const good: ReleaseFacts = {
      trailS: 0.6,
      brakeAtTurnIn: 0.5,
      brakeEndPastApexM: -3,
      maxDrop: 0.2,
      reapply: 0,
    };
    expect(releaseGrade(good, 1)).toBe('good');
    expect(releaseGrade({ ...good, brakeAtTurnIn: 0 }, 1)).toBe('early');
    expect(releaseGrade({ ...good, brakeEndPastApexM: 15 }, 1)).toBe('long');
    expect(releaseGrade({ ...good, maxDrop: 0.9 }, 1)).toBe('abrupt');
    expect(releaseGrade({ ...good, maxDrop: 0.35 }, 3)).toBe('abrupt');
  });
});

describe('sequences', () => {
  const c = (id: string, entryM: number) => ({ id, entryM, exitM: entryM + 100 });
  it('chains the corners that follow closely', () => {
    const corners = [c('T1', 0), c('T2', 200), c('T3', 900)];
    expect(sequenceFrom(corners, 'T1').map((x) => x.id)).toEqual(['T1', 'T2']);
    expect(sequenceFrom(corners, 'T3')).toHaveLength(1);
    expect(sequenceFrom(corners, 'T9')).toEqual([]);
  });
});
