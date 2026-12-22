import { describe, expect, it } from 'vitest';
import { type LessonAttempt, type LiveLesson, lessonScore, lessonTolerance } from '../lesson.ts';
import { lessonRequestTakes, lessonResultTakes } from './lesson.ts';
import {
  brakePercentSegment,
  cornerSegment,
  LESSON_LINES,
  numberSegment,
  utteranceKeys,
} from './phrases.ts';
import { radioHarness } from './testing.ts';

const attempt = (
  n: number,
  measured: number,
  verdict: LessonAttempt['verdict'],
): LessonAttempt => ({
  n,
  target: 60,
  measured,
  verdict,
  voidReason: null,
});

const lessonOf = (change: Partial<LiveLesson> = {}): LiveLesson => {
  const attempts = change.attempts ?? [];
  return {
    exercise: 'brakeStep',
    cornerId: null,
    voice: 'all',
    phase: 'waiting',
    target: 60,
    level: 1,
    tolerance: lessonTolerance('wheel', 1),
    planned: 5,
    startedAt: 1,
    score: lessonScore(attempts),
    ...change,
    attempts,
  };
};

const keys = (u: Parameters<typeof utteranceKeys>[0]) => utteranceKeys(u);

function harness() {
  const h = radioHarness({ mode: 'training', trainingProfile: 'free' });
  const show = (lesson: LiveLesson, ms = 1000) => {
    h.sim.lesson = lesson;
    h.run(ms, { lesson: true });
  };
  const said = () => h.said().map(keys);
  return { ...h, show, said };
}

describe('what the engineer says in a lesson', () => {
  it('asks for the target and then says the value and the correction', () => {
    expect(keys(lessonRequestTakes(lessonOf(), true).utterance)).toEqual([
      LESSON_LINES.open,
      brakePercentSegment(60),
      LESSON_LINES.onStraight,
    ]);
    expect(keys(lessonResultTakes(attempt(1, 44, 'low')).utterance)).toEqual([
      LESSON_LINES.youHit,
      numberSegment(44),
      LESSON_LINES.low,
    ]);
  });

  it('names the corner in corner exercises', () => {
    const lesson = lessonOf({ exercise: 'brakeRelease', cornerId: 'T7', target: null });
    expect(keys(lessonRequestTakes(lesson, false).utterance)[0]).toBe(cornerSegment(7));
  });

  it('speaks on a track without lap timing, but never with the brake on', () => {
    const h = harness();
    h.sim.lapValid = undefined;
    h.sim.brake = 0.5;
    h.show(lessonOf({ phase: 'armed' }));
    expect(h.said()).toEqual([]);
    h.sim.brake = 0;
    h.show(lessonOf({ phase: 'armed' }), 4000);
    expect(h.said()).toEqual([
      [LESSON_LINES.open, brakePercentSegment(60), LESSON_LINES.onStraight],
    ]);
  });

  it('asks once while armed and gives the result once', () => {
    const h = harness();
    h.show(lessonOf({ phase: 'armed' }), 8000);
    h.show(lessonOf({ attempts: [attempt(1, 58, 'hit')] }), 8000);
    expect(h.said().slice(1)).toEqual([[LESSON_LINES.youHit, numberSegment(58), LESSON_LINES.hit]]);
  });

  it('says only misses with "less" and only the closing line with "end"', () => {
    const less = harness();
    less.show(lessonOf({ voice: 'less' }));
    less.show(lessonOf({ voice: 'less', attempts: [attempt(1, 58, 'hit')] }), 5000);
    expect(less.said()).toEqual([]);

    const end = harness();
    end.show(lessonOf({ voice: 'end', phase: 'armed' }), 3000);
    end.show(lessonOf({ voice: 'end', planned: 1 }));
    end.show(
      lessonOf({ voice: 'end', planned: 1, phase: 'done', attempts: [attempt(1, 58, 'hit')] }),
      5000,
    );
    expect(end.said()).toEqual([[LESSON_LINES.endGood]]);
  });
});
