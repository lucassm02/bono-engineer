/**
 * What to work on next (spec 25). Pure: it reads what the lap comparison and the session already
 * measured. The "focus" compares a typical recent lap with the driver's reference, so the losses
 * are the ones that repeat and not the mistakes of one lap.
 */

import type { CornerLossReport, CornerLossRow } from './analysis.ts';
import type { Id, SessionEvent } from './domain.ts';
import { isCounted, isHit, type LessonExercise, type LessonRecord } from './lesson.ts';

/** Recent valid laps the typical lap is picked from. */
export const FOCUS_RECENT_LAPS = 10;
/** A lap slower than this share of the best of the pool is not a typical one. */
export const FOCUS_CLEAN_RATIO = 1.07;

export interface FocusLap {
  id: Id;
  timeMs: number;
  startedAt: number;
}

/**
 * The typical lap (median of the clean recent ones) and the lap to compare it with: the fastest
 * reference, or else the driver's best. Null when there are no two different laps.
 */
export function pickFocusLaps<T extends FocusLap>(
  own: readonly T[],
  references: readonly T[],
  pool: readonly T[] = own,
): { typical: T; reference: T; isReference: boolean } | null {
  const recent = [...pool].sort((a, b) => b.startedAt - a.startedAt).slice(0, FOCUS_RECENT_LAPS);
  if (recent.length === 0) return null;
  const best = Math.min(...recent.map((l) => l.timeMs));
  const clean = recent
    .filter((l) => l.timeMs <= best * FOCUS_CLEAN_RATIO)
    .sort((a, b) => a.timeMs - b.timeMs);
  // the slower middle one, so two laps still give something to compare
  const typical = clean[Math.floor(clean.length / 2)]!;
  const fastest = (laps: readonly T[]) =>
    [...laps].filter((l) => l.id !== typical.id).sort((a, b) => a.timeMs - b.timeMs)[0];
  const ref = fastest(references);
  const reference = ref ?? fastest(own);
  return reference ? { typical, reference, isReference: ref !== undefined } : null;
}

/** The lesson that works on each cause the comparison can name. */
const LESSON_OF_CAUSE: Record<string, { module: number; exercise: LessonExercise }> = {
  brakeEarlier: { module: 1, exercise: 'brakeSpot' },
  brakeLater: { module: 1, exercise: 'brakeSpot' },
  softBraking: { module: 2, exercise: 'brakePeak' },
  noTrailBraking: { module: 3, exercise: 'brakeRelease' },
  frontLock: { module: 3, exercise: 'brakeRelease' },
  steeringCorrections: { module: 4, exercise: 'turnOnce' },
  coasting: { module: 5, exercise: 'shortCoast' },
  lateThrottle: { module: 5, exercise: 'gasRamp' },
  exitSlip: { module: 5, exercise: 'gasRamp' },
  slowerExit: { module: 5, exercise: 'gasRamp' },
};

const WHOLE_CORNER = { module: 6, exercise: 'fullCorner' as LessonExercise };

export interface LessonSuggestion {
  module: number;
  exercise: LessonExercise;
  cornerId: string;
  cornerName: string | null;
  lossMs: number;
  /** The cause in the words of the comparison (pt-BR); null when none was confident. */
  cause: string | null;
}

/** The lesson that works on the cause of one corner's loss. */
export function lessonForCorner(row: CornerLossRow): LessonSuggestion {
  const reason = row.reasons.find((r) => LESSON_OF_CAUSE[r.kind]) ?? row.reasons[0];
  const lesson = (reason && LESSON_OF_CAUSE[reason.kind]) || WHOLE_CORNER;
  return {
    ...lesson,
    cornerId: row.cornerId,
    cornerName: row.name,
    lossMs: row.lossMs,
    cause: reason?.message ?? null,
  };
}

/** The lesson for the corner that loses the most; null when no corner stands out. */
export function suggestLesson(report: CornerLossReport): LessonSuggestion | null {
  const row = report.rows[0];
  return row ? lessonForCorner(row) : null;
}

/** Attempts per corner of the warm-up before driving. */
export const WARMUP_REPS = 3;

/** `GET /api/analysis/focus`: where the driver loses time on a track, and what to train. */
export interface DrivingFocus {
  trackId: Id;
  carCode: number;
  trackName: string | null;
  /** The typical lap and what it was compared with. */
  lapTimeMs: number;
  referenceTimeMs: number;
  /** True when compared with a reference lap; false with the driver's own best. */
  againstReference: boolean;
  report: CornerLossReport;
  suggestion: LessonSuggestion | null;
}

// ---------------------------------------------------------------------------- race debrief

/** A lap this much slower than the typical one of the race cost something worth telling. */
export const DEBRIEF_SLOW_RATIO = 1.03;
/** Lap list of the debrief. */
export const DEBRIEF_MAX_LAPS = 3;

export interface DebriefLap {
  number: number;
  timeMs: number;
  valid: boolean;
}

export interface RaceDebrief {
  /** Median clean lap (ms); null with fewer than 3 laps after the start. */
  typicalMs: number | null;
  bestMs: number | null;
  /** Laps that cost the most against the typical one, biggest first. */
  lostLaps: { lap: number; lostMs: number; invalid: boolean; impacts: number }[];
  /** Median of the second half minus the first (ms, positive = slower); null with few laps. */
  fadeMs: number | null;
  invalidLaps: number;
  impacts: number;
  /** Laps with at least one impact. */
  impactLaps: number[];
}

const median = (values: readonly number[]): number => {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
};

/** The first lap is left out of the times: a standing start is not comparable. */
export function raceDebrief(
  laps: readonly DebriefLap[],
  events: readonly SessionEvent[],
): RaceDebrief {
  const hits = events.filter((e) => e.kind === 'impact');
  const flying = laps.filter((l) => l.number > 1);
  const best = flying.length ? Math.min(...flying.map((l) => l.timeMs)) : null;
  const clean = flying.filter((l) => best !== null && l.timeMs <= best * FOCUS_CLEAN_RATIO);
  const typical = clean.length >= 3 ? median(clean.map((l) => l.timeMs)) : null;

  const lostLaps =
    typical === null
      ? []
      : flying
          .filter((l) => l.timeMs > typical * DEBRIEF_SLOW_RATIO)
          .map((l) => ({
            lap: l.number,
            lostMs: Math.round(l.timeMs - typical),
            invalid: !l.valid,
            impacts: hits.filter((e) => e.lap === l.number).length,
          }))
          .sort((a, b) => b.lostMs - a.lostMs)
          .slice(0, DEBRIEF_MAX_LAPS);

  let fadeMs: number | null = null;
  if (clean.length >= 6) {
    const half = Math.floor(clean.length / 2);
    const times = clean.map((l) => l.timeMs);
    fadeMs = Math.round(median(times.slice(-half)) - median(times.slice(0, half)));
  }

  return {
    typicalMs: typical === null ? null : Math.round(typical),
    bestMs: best,
    lostLaps,
    fadeMs,
    invalidLaps: laps.filter((l) => !l.valid).length,
    impacts: hits.length,
    impactLaps: [...new Set(hits.map((e) => e.lap))].sort((a, b) => a - b),
  };
}

// ---------------------------------------------------------------------------- before and after

/** Normal laps read on each side of a lesson. */
export const EFFECT_LAPS = 5;
export const EFFECT_MIN_LAPS = 2;

/** `GET /api/lessons/:id/effect`: time lost in the lesson's corner, in the normal laps. */
export interface LessonEffect {
  /** Median loss against the same lap, before and after (ms). */
  beforeMs: number;
  afterMs: number;
  beforeLaps: number;
  afterLaps: number;
}

/** Null until there are enough laps on both sides. */
export function lessonEffect(
  before: readonly number[],
  after: readonly number[],
): LessonEffect | null {
  if (before.length < EFFECT_MIN_LAPS || after.length < EFFECT_MIN_LAPS) return null;
  return {
    beforeMs: Math.round(median(before)),
    afterMs: Math.round(median(after)),
    beforeLaps: before.length,
    afterLaps: after.length,
  };
}

// ---------------------------------------------------------------------------- driver profile

export const PROFILE_WEEKS = 8;
const WEEK_MS = 7 * 24 * 3600_000;

export type ProfileSkill = 'braking' | 'release' | 'exit';

const SKILL_OF_EXERCISE: Partial<Record<LessonExercise, ProfileSkill>> = {
  brakeSpot: 'braking',
  brakeStep: 'braking',
  brakePeak: 'braking',
  brakeQuick: 'braking',
  brakeStraight: 'braking',
  trackMarks: 'braking',
  brakeRelease: 'release',
  turnOnce: 'release',
  gasSteer: 'exit',
  shortCoast: 'exit',
  gasRamp: 'exit',
};

export interface ProfileWeek {
  /** 0 = the last seven days. */
  weeksAgo: number;
  /** Hits among counted lesson attempts, per skill; null without attempts. */
  skills: Record<ProfileSkill, { hits: number; counted: number } | null>;
  /** Median spread of the clean laps of the week's sessions (ms); smaller is steadier. */
  spreadMs: number | null;
}

/** `GET /api/analysis/profile`: the weeks with anything to show, oldest first. */
export interface DriverProfile {
  weeks: ProfileWeek[];
}

export function driverProfile(
  lessons: readonly Pick<LessonRecord, 'exercise' | 'attempts' | 'startedAt'>[],
  sessions: readonly { startedAt: number; spreadMs: number }[],
  now: number,
): DriverProfile {
  const weekOf = (at: number) => Math.floor(Math.max(0, now - at) / WEEK_MS);
  const weeks: ProfileWeek[] = [];
  for (let weeksAgo = PROFILE_WEEKS - 1; weeksAgo >= 0; weeksAgo--) {
    const skills: ProfileWeek['skills'] = { braking: null, release: null, exit: null };
    for (const lesson of lessons) {
      const skill = SKILL_OF_EXERCISE[lesson.exercise];
      if (!skill || weekOf(lesson.startedAt) !== weeksAgo) continue;
      const counted = lesson.attempts.filter(isCounted);
      if (counted.length === 0) continue;
      const sum = skills[skill] ?? { hits: 0, counted: 0 };
      skills[skill] = {
        hits: sum.hits + counted.filter(isHit).length,
        counted: sum.counted + counted.length,
      };
    }
    const spreads = sessions.filter((s) => weekOf(s.startedAt) === weeksAgo).map((s) => s.spreadMs);
    const spreadMs = spreads.length ? Math.round(median(spreads)) : null;
    if (spreadMs !== null || Object.values(skills).some(Boolean)) {
      weeks.push({ weeksAgo, skills, spreadMs });
    }
  }
  return { weeks };
}
