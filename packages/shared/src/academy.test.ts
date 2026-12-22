import { describe, expect, it } from 'vitest';
import {
  ACADEMY,
  type AcademyLesson,
  exerciseState,
  lessonPassed,
  moduleState,
  nextModule,
} from './academy.ts';
import type { LessonAttempt } from './lesson.ts';
import { layoutsOfVenue } from './tracks/catalog.ts';

const attempts = (measured: number[]): LessonAttempt[] =>
  measured.map((m, i) => ({
    n: i + 1,
    target: 60,
    measured: m,
    verdict: 'hit',
    voidReason: null,
  }));

const lesson = (venue: string, day: number, over: Partial<AcademyLesson> = {}): AcademyLesson => ({
  exercise: 'brakePeak',
  equipment: 'wheel',
  attempts: attempts([60, 62, 58, 65, 75]),
  carCode: 1,
  startedAt: new Date(2026, 11, day, 20).getTime(),
  venue,
  ...over,
});

const braking = ACADEMY[1]!;
const peak = braking.exercises[1]!;

describe('academy', () => {
  it('has ten modules in order, on tracks that exist in the catalogue', () => {
    expect(ACADEMY.map((m) => m.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const e of ACADEMY.flatMap((m) => m.exercises)) {
      expect(layoutsOfVenue(e.train), e.train).not.toHaveLength(0);
      expect(layoutsOfVenue(e.proof), e.proof).not.toHaveLength(0);
    }
  });

  it('passes with four of five inside the narrowest tolerance', () => {
    expect(lessonPassed(lesson('x', 1))).toBe(true);
    // ±10 points would be a hit on level 1, not on level 3
    expect(lessonPassed(lesson('x', 1, { attempts: attempts([60, 62, 58, 70, 70]) }))).toBe(false);
    expect(lessonPassed(lesson('x', 1, { attempts: attempts([60, 60, 60, 60]) }))).toBe(false);
  });

  it('is mastered only with the proof track, another track and two days', () => {
    const train = lesson(peak.train, 1);
    expect(exerciseState(peak, [])).toBe('new');
    expect(exerciseState(peak, [train, lesson(peak.train, 2)])).toBe('training');
    expect(exerciseState(peak, [train, lesson(peak.proof, 1)])).toBe('training');
    expect(exerciseState(peak, [train, lesson(peak.proof, 2)])).toBe('mastered');
    expect(exerciseState(peak, [train, lesson(peak.proof, 2, { carCode: 2 })])).toBe('training');
    expect(exerciseState(peak, [train, lesson(peak.proof, 2)], 2)).toBe('new');
  });

  it('continues on the first ready module not yet mastered', () => {
    expect(nextModule([])?.n).toBe(1);
    const done = braking.exercises.flatMap((e) =>
      [lesson(e.train, 1), lesson(e.proof, 2)].map((l) => ({ ...l, exercise: e.id })),
    );
    expect(moduleState(braking, done)).toBe('mastered');
    const marked = ACADEMY[0]!.exercises.flatMap((e) =>
      [lesson(e.train, 1), lesson(e.proof, 2)].map((l) => ({ ...l, exercise: e.id })),
    );
    expect(nextModule([...marked, ...done])?.n).toBe(3);
    expect(ACADEMY.every((m) => m.exercises.length > 0)).toBe(true);
  });
});
