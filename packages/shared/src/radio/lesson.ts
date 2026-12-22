/**
 * Training lessons (spec 22): the engineer asks for the pedal ("sessenta por cento de freio") and
 * says how close the driver got. It never speaks with the brake on or while cornering.
 */

import { BRAKE_ON_THRESHOLD } from '../analysis.ts';
import type { LessonAttempt, LiveLesson } from '../lesson.ts';
import { isCounted, isHit } from '../lesson.ts';
import type { LiveFrame } from '../live.ts';
import { CORNERING_G } from './context.ts';
import {
  brakePercentSegment,
  CAUSE_ACTIONS,
  cornerSegment,
  LESSON_LINES,
  numberSegment,
  type RadioUtterance,
} from './phrases.ts';
import { cornerNumber } from './rules.ts';
import type { RadioCandidate, RadioRule } from './types.ts';

/** A result not spoken this long after the attempt is dropped (ms). */
export const LESSON_RESULT_MAX_AGE_MS = 15_000;
/** The same target is not asked again before this (ms): one request per straight. */
export const LESSON_REPEAT_MS = 12_000;
/** Share of hits that ends a lesson with praise. */
const GOOD_SHARE = 0.6;

/** A verdict without a line has no recording yet: the panel shows it in silence. */
const VERDICT_LINES: Partial<Record<NonNullable<LessonAttempt['verdict']>, string>> = {
  hit: LESSON_LINES.hit,
  'near-low': LESSON_LINES.nearLow,
  'near-high': LESSON_LINES.nearHigh,
  low: LESSON_LINES.low,
  high: LESSON_LINES.high,
  good: LESSON_LINES.releaseGood,
  early: LESSON_LINES.releaseEarly,
  long: LESSON_LINES.releaseLong,
  abrupt: LESSON_LINES.releaseAbrupt,
  mark: LESSON_LINES.mark,
  earlier: CAUSE_ACTIONS.brakeEarly,
  later: LESSON_LINES.spotLate,
  slow: LESSON_LINES.quickSlow,
  turning: LESSON_LINES.turning,
  wheelOnGas: 'Na próxima, tire um pouco de volante.',
  coastLong: CAUSE_ACTIONS.coasting,
  sawing: LESSON_LINES.sawing,
  coastNone: LESSON_LINES.coastNone,
  slowExit: CAUSE_ACTIONS.lateThrottle,
  stab: 'Na próxima, acelere de forma progressiva.',
  lift: 'Na próxima, abra o acelerador mais devagar.',
};

/** What the panel reads when there is nothing to say out loud. */
const SILENT_LABELS: Partial<Record<NonNullable<LessonAttempt['verdict']>, string>> = {
  slowBlock: 'Perdeu tempo no conjunto.',
};

/** Takes, longest first: the full sentence, then shorter ways to say the essential. */
interface Takes {
  utterance: RadioUtterance;
  alternatives: RadioUtterance[];
}

function takes(...options: string[][]): Takes {
  const [utterance = [], ...alternatives] = options.filter((o) => o.length > 0);
  return { utterance, alternatives };
}

export function lessonResultTakes(a: LessonAttempt): Takes {
  if (a.voidReason) {
    return takes([a.voidReason === 'short' ? LESSON_LINES.short : LESSON_LINES.void]);
  }
  const line = a.reapply
    ? LESSON_LINES.releaseReapply
    : a.verdict
      ? VERDICT_LINES[a.verdict]
      : undefined;
  const verdict = line ? [line] : [];
  if (a.target === null || a.measured === null || a.measured < 1) return takes(verdict);
  const value = [LESSON_LINES.youHit, numberSegment(Math.min(100, a.measured))];
  return takes([...value, ...verdict], verdict, value);
}

function endLine(lesson: LiveLesson): string {
  const { counted, hits, trend } = lesson.score;
  if (counted > 0 && hits / counted >= GOOD_SHARE) return LESSON_LINES.endGood;
  return trend !== null && trend < 0 ? LESSON_LINES.endBetter : LESSON_LINES.endRepeat;
}

/** The request for the next attempt. `opening` adds "Vamos treinar o freio.". */
export function lessonRequestTakes(lesson: LiveLesson, opening: boolean): Takes {
  const corner = lesson.cornerId ? cornerNumber(lesson.cornerId) : null;
  const at = corner ? [cornerSegment(corner)] : [];
  const open = opening ? [LESSON_LINES.open] : [];
  if (lesson.exercise === 'brakeRelease') {
    const ask = CAUSE_ACTIONS.heldBrake;
    return takes([...open, ...at, ask], [...at, ask], [ask]);
  }
  // the drills without a pedal target only announce the corner, once
  if (lesson.target === null) return opening ? takes([...open, ...at], at) : takes([]);
  const percent = brakePercentSegment(lesson.target);
  if (lesson.exercise === 'brakeStep') {
    const where = [percent, LESSON_LINES.onStraight];
    return takes([...open, ...where], where, [percent]);
  }
  return takes([...open, ...at, percent], [...at, percent], [percent]);
}

interface LessonState {
  startedAt: number | null;
  /** Attempts already turned into speech. */
  seen: number;
  level: number;
  result: RadioCandidate | null;
  expiresT: number;
  opened: boolean;
  /** The request already made while the same attempt is still armed. */
  asked: string | null;
  askedT: number;
  /** Last target spoken, for "Fala menos". */
  target: string | null;
}

const init = (): LessonState => ({
  startedAt: null,
  seen: 0,
  level: 1,
  result: null,
  expiresT: 0,
  opened: false,
  asked: null,
  askedT: 0,
  target: null,
});

const calm = (frame: LiveFrame) =>
  frame.car.brake < BRAKE_ON_THRESHOLD && Math.abs(frame.g?.lateral ?? 0) < CORNERING_G;

function resultCandidate(lesson: LiveLesson, s: LessonState): RadioCandidate | null {
  const attempt = lesson.attempts.at(-1)!;
  const voice = lesson.voice ?? 'all';
  const done = lesson.phase === 'done';
  const counted = lesson.attempts.filter(isCounted).length;
  const { utterance, alternatives } = lessonResultTakes(attempt);
  const after: string[] = [];
  if (done) after.push(endLine(lesson));
  else if (lesson.level > s.level) after.push(LESSON_LINES.levelUp);
  else if (lesson.level < s.level) after.push(LESSON_LINES.levelDown);
  else if (!attempt.voidReason && counted === lesson.planned - 1)
    after.push(LESSON_LINES.lastAttempt);

  // marking a whole lap, a line at every braking would be noise
  const silent =
    (!done && (voice === 'end' || (voice === 'less' && isHit(attempt)))) ||
    (lesson.exercise === 'trackMarks' && attempt.verdict === 'mark') ||
    (utterance.length === 0 && after.length === 0);
  const full = utterance as string[];
  const shorter = alternatives as string[][];
  // At the end the closing line matters more than the last number.
  const fallback = done ? [after] : after.length ? [full, ...shorter] : shorter;
  const spoken = voice === 'end' ? takes(after) : takes([...full, ...after], ...fallback);
  return {
    key: `result-${lesson.startedAt}-${attempt.n}`,
    ...(silent ? { utterance: [], panelOnly: true } : spoken),
    label: [...(full.length ? full : [SILENT_LABELS[attempt.verdict!] ?? '']), ...after]
      .filter((key) => !key.startsWith('@'))
      .join(' ')
      .replace(
        LESSON_LINES.youHit,
        attempt.measured === null ? LESSON_LINES.youHit : `Chegou em ${attempt.measured}%.`,
      ),
    evidence: {
      attempt: attempt.n,
      target: attempt.target,
      measured: attempt.measured,
      verdict: attempt.verdict,
      voidReason: attempt.voidReason,
    },
    postLine: true,
  };
}

export const lessonRule: RadioRule<LessonState> = {
  id: 'lesson',
  priority: 'instruction',
  modes: ['training'],
  lesson: true,
  init,
  evaluate(ctx, s) {
    const lesson = ctx.frame.lesson;
    if (!lesson) {
      Object.assign(s, init());
      return [];
    }
    if (s.startedAt !== lesson.startedAt) {
      Object.assign(s, init(), {
        startedAt: lesson.startedAt,
        seen: lesson.attempts.length,
        level: lesson.level,
      });
    }
    if (lesson.attempts.length > s.seen) {
      s.result = resultCandidate(lesson, s);
      s.expiresT = ctx.t + LESSON_RESULT_MAX_AGE_MS;
      s.seen = lesson.attempts.length;
      s.level = lesson.level;
    }
    if (s.result && ctx.t > s.expiresT) s.result = null;
    if (lesson.phase !== 'armed') s.asked = null;

    // With the track layout the engine measures the free window; without it, the car being calm
    // is all there is to go by.
    const known = !!ctx.frame.nextCorner;
    const out: RadioCandidate[] = [];
    const push = (candidate: RadioCandidate) => {
      if (candidate.panelOnly) out.push(candidate);
      else if (known) out.push({ ...candidate, needsFreeWindow: true });
      else if (calm(ctx.frame)) out.push(candidate);
    };
    if (s.result) push({ ...s.result, priority: 'feedback' });

    if (lesson.phase === 'armed' && (lesson.voice ?? 'all') !== 'end') {
      const id = `${lesson.startedAt}-${lesson.attempts.length}`;
      const target = `${lesson.cornerId}|${lesson.target}`;
      const repeated =
        s.asked === id || (s.target === target && ctx.t - s.askedT < LESSON_REPEAT_MS);
      const unchanged = lesson.voice === 'less' && s.target === target;
      const request = lessonRequestTakes(lesson, !s.opened);
      if (!repeated && !unchanged && request.utterance.length > 0) {
        push({
          ...request,
          key: `request-${id}`,
          label: `Aula: ${lesson.target === null ? 'soltura do freio' : `${lesson.target}% de freio`}`,
          evidence: { target: lesson.target, attempt: lesson.attempts.length + 1 },
          postLine: true,
        });
      }
    }
    return out;
  },
  delivered(candidate, s, ctx) {
    if (candidate.key === s.result?.key) {
      s.result = null;
      return;
    }
    const lesson = ctx.frame.lesson;
    if (!lesson) return;
    s.opened = true;
    s.asked = `${lesson.startedAt}-${lesson.attempts.length}`;
    s.askedT = ctx.t;
    s.target = `${lesson.cornerId}|${lesson.target}`;
  },
  interrupt(s) {
    s.result = null;
  },
};
