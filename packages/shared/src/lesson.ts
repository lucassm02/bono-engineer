/**
 * Training lessons (spec 22): targets, tolerances, verdicts, progression and scoreboard.
 * Pure: no clock, no randomness of its own. Pedal values are percentages (0..100).
 */

export type LessonExercise =
  | 'brakeStep'
  | 'brakePeak'
  | 'brakeRelease'
  | 'brakeSpot'
  | 'brakeQuick'
  | 'brakeStraight'
  | 'turnOnce'
  | 'gasSteer'
  | 'shortCoast'
  | 'gasRamp'
  | 'fullCorner'
  | 'cornerBlock'
  | 'trackMarks'
  | 'steadyStint'
  | 'oneChange';
export type LessonEquipment = 'wheel' | 'pad';
/** How much the engineer says: every attempt, only what changed or missed, or only the end. */
export type LessonVoice = 'all' | 'less' | 'end';
export type LessonLevel = 1 | 2 | 3;

/** `near-*` missed the target but inside the second band; `low`/`high` are outside it. */
export type BrakeVerdict = 'hit' | 'near-low' | 'near-high' | 'low' | 'high';
export type ReleaseGrade = 'good' | 'early' | 'long' | 'abrupt';
/**
 * Verdicts of the other braking drills (spec 24). `mark` is the pass that sets the point to repeat:
 * it is shown but never counted.
 */
export type TechniqueVerdict =
  | 'mark'
  | 'earlier'
  | 'later'
  | 'slow'
  | 'turning'
  | 'sawing'
  | 'wheelOnGas'
  | 'coastNone'
  | 'coastLong'
  | 'stab'
  | 'lift'
  | 'slowBlock'
  | 'slowExit'
  | 'slowerLap'
  | 'fasterLap'
  | 'slowerPass';
export type LessonVoidReason =
  | 'packets'
  | 'interrupted'
  | 'short'
  | 'noBraking'
  | 'noTurn'
  | 'noThrottle'
  | 'invalidLap'
  | 'contact';

export interface LessonAttempt {
  n: number;
  /** Target pedal %, null for the release exercise. */
  target: number | null;
  /** Measured pedal %, null when the attempt is void. */
  measured: number | null;
  verdict: BrakeVerdict | ReleaseGrade | TechniqueVerdict | null;
  /**
   * What the drill measures besides the pedal: metres after (+) or before the mark, seconds up to
   * the peak, or the wheel at the peak as a fraction of the most turned in the pass.
   */
  value?: number;
  /** The corner of the braking, when the lesson covers the whole lap. */
  cornerId?: string;
  voidReason: LessonVoidReason | null;
  /** The release was graded abrupt because the driver pressed again. */
  reapply?: boolean;
  /** A hit at the narrowest tolerance, which is what the learning trail counts (spec 24). */
  strict?: boolean;
  /** The braking itself: pedal % evenly spaced over `durationS`. Left out of the live frames. */
  curve?: number[];
  durationS?: number;
}

/** Most points kept of one braking. */
export const LESSON_CURVE_POINTS = 80;

/** A finished lesson as it is stored. */
export interface LessonRecord {
  id: string;
  sessionId: string | null;
  trackId: string | null;
  /** Null on the straight. */
  cornerId: string | null;
  carCode: number | null;
  exercise: LessonExercise;
  equipment: LessonEquipment;
  /** Level reached when the lesson ended. */
  levelEnd: LessonLevel;
  attempts: LessonAttempt[];
  startedAt: number;
  endedAt: number;
}

export interface Tolerance {
  hit: number;
  near: number;
}

const TOLERANCES: Record<LessonEquipment, Record<LessonLevel, Tolerance>> = {
  wheel: { 1: { hit: 10, near: 15 }, 2: { hit: 7, near: 12 }, 3: { hit: 5, near: 10 } },
  pad: { 1: { hit: 12, near: 20 }, 2: { hit: 10, near: 17 }, 3: { hit: 8, near: 14 } },
};

export const lessonTolerance = (equipment: LessonEquipment, level: LessonLevel): Tolerance =>
  TOLERANCES[equipment][level];

/** At a 100% target the pedal only has to reach this. */
const FULL_PEDAL_HIT = 97;

export function brakeVerdict(target: number, measured: number, tol: Tolerance): BrakeVerdict {
  if (target >= 100 && measured >= FULL_PEDAL_HIT) return 'hit';
  const deviation = measured - target;
  if (target < 100 && Math.abs(deviation) <= tol.hit) return 'hit';
  if (Math.abs(deviation) <= tol.near) return deviation < 0 ? 'near-low' : 'near-high';
  return deviation < 0 ? 'low' : 'high';
}

export interface ReleaseFacts {
  trailS: number;
  /** Pedal at turn-in, as a fraction of the peak. */
  brakeAtTurnIn: number;
  /** How far past the geometric apex the pedal was still at 10% or more (m, ≤ 0 = before). */
  brakeEndPastApexM: number;
  maxDrop: number;
  reapply: number;
}

/** Starting thresholds, to be recalibrated on track (spec 22). */
export const RELEASE_LIMITS = {
  minTrailS: 0.15,
  minBrakeAtTurnIn: 0.1,
  maxPastApexM: 5,
  maxDrop: { 1: 0.4, 2: 0.35, 3: 0.3 } satisfies Record<LessonLevel, number>,
  maxReapply: 0.1,
} as const;

/** First grade that applies, in this order. */
export function releaseGrade(f: ReleaseFacts, level: LessonLevel): ReleaseGrade {
  if (f.trailS < RELEASE_LIMITS.minTrailS || f.brakeAtTurnIn < RELEASE_LIMITS.minBrakeAtTurnIn) {
    return 'early';
  }
  if (f.brakeEndPastApexM > RELEASE_LIMITS.maxPastApexM) return 'long';
  if (f.maxDrop > RELEASE_LIMITS.maxDrop[level] || f.reapply > RELEASE_LIMITS.maxReapply) {
    return 'abrupt';
  }
  return 'good';
}

export const isHit = (a: LessonAttempt): boolean => a.verdict === 'hit' || a.verdict === 'good';

/** Whether the attempt counts for the score, the level and the end of the lesson. */
export const isCounted = (a: LessonAttempt): boolean => !a.voidReason && a.verdict !== 'mark';

/** Accepted on each level, the last being what the learning trail asks for. */
export const DRILL_LIMITS = {
  /** Metres either side of the mark (a 10 m spread, then 5 m). */
  brakeSpot: { 1: 5, 2: 4, 3: 2.5 },
  /** Seconds from the first touch to 95% of the peak. */
  brakeQuick: { 1: 0.4, 2: 0.35, 3: 0.3 },
  /** Wheel at the peak, as a fraction of the most turned in the pass. */
  brakeStraight: { 1: 0.2, 2: 0.15, 3: 0.1 },
  /** Changes of direction of the wheel between turn-in and the apex. */
  turnOnce: { 1: 1, 2: 0, 3: 0 },
  /** Seconds adding wheel with the throttle open. */
  gasSteer: { 1: 0.6, 2: 0.4, 3: 0.25 },
  /** Most seconds on neither pedal; there is also a least, `COAST_MIN_S`. */
  shortCoast: { 1: 1.2, 2: 0.9, 3: 0.6 },
  /** Most the throttle may come back down once opened. */
  gasRamp: { 1: 0.2, 2: 0.15, 3: 0.1 },
  /** Seconds over the reference lap through a sequence. */
  cornerBlock: { 1: 0.6, 2: 0.4, 3: 0.25 },
  /** Metres either side of each mark on a new track. */
  trackMarks: { 1: 10, 2: 7, 3: 5 },
  /** Seconds either side of the first lap (a 0.3 s spread on level 3). */
  steadyStint: { 1: 0.5, 2: 0.3, 3: 0.15 },
  /** Seconds against the usual pass before the change: negative asks for a gain. */
  oneChange: { 1: 0.1, 2: 0, 3: -0.05 },
} as const;

/** Passes that say how long the corner usually takes, before anything is changed. */
export const BASELINE_PASSES = 3;

export function stintVerdict(deltaS: number, level: LessonLevel) {
  if (Math.abs(deltaS) <= DRILL_LIMITS.steadyStint[level]) return 'hit';
  return deltaS > 0 ? 'slowerLap' : 'fasterLap';
}

export const changeVerdict = (deltaS: number, level: LessonLevel) =>
  deltaS <= DRILL_LIMITS.oneChange[level] ? 'hit' : 'slowerPass';

/** Leaving the sequence this much slower than on the reference lap is what to fix first. */
const SLOW_EXIT_KMH = 3;

export function blockVerdict(deltaS: number, exitDeltaKmh: number, level: LessonLevel) {
  if (deltaS <= DRILL_LIMITS.cornerBlock[level]) return 'hit';
  return exitDeltaKmh < -SLOW_EXIT_KMH ? 'slowExit' : 'slowBlock';
}

/** Corners this close (m) are driven as one sequence. */
const SEQUENCE_GAP_M = 150;
const SEQUENCE_MAX = 4;

/** The corner with the ones chained to it; alone when nothing follows closely. */
export function sequenceFrom<T extends { id: string; entryM: number; exitM: number }>(
  corners: readonly T[],
  firstId: string,
): T[] {
  const i = corners.findIndex((c) => c.id === firstId);
  if (i < 0) return [];
  const out = [corners[i]!];
  for (const c of corners.slice(i + 1)) {
    if (out.length === SEQUENCE_MAX || c.entryM - out.at(-1)!.exitM >= SEQUENCE_GAP_M) break;
    out.push(c);
  }
  return out;
}

/** Going straight from brake to throttle leaves the car no time to settle. */
export const COAST_MIN_S = 0.05;
/** Most the throttle may rise within 100 ms. */
export const RAMP_MAX_JUMP: Record<LessonLevel, number> = { 1: 0.7, 2: 0.6, 3: 0.5 };

export const turnVerdict = (changes: number, level: LessonLevel) =>
  changes <= DRILL_LIMITS.turnOnce[level] ? 'hit' : 'sawing';

export const gasSteerVerdict = (seconds: number, level: LessonLevel) =>
  seconds <= DRILL_LIMITS.gasSteer[level] ? 'hit' : 'wheelOnGas';

export function coastVerdict(seconds: number, level: LessonLevel) {
  if (seconds < COAST_MIN_S) return 'coastNone';
  return seconds <= DRILL_LIMITS.shortCoast[level] ? 'hit' : 'coastLong';
}

export function rampVerdict(maxDrop: number, maxJump: number, level: LessonLevel) {
  if (maxDrop > DRILL_LIMITS.gasRamp[level]) return 'lift';
  return maxJump > RAMP_MAX_JUMP[level] ? 'stab' : 'hit';
}

/** A quick peak this many points under the usual one is not the braking of that corner. */
const QUICK_LOW_POINTS = 15;

export function spotVerdict(offsetM: number, level: LessonLevel) {
  if (Math.abs(offsetM) <= DRILL_LIMITS.brakeSpot[level]) return 'hit';
  return offsetM < 0 ? 'earlier' : 'later';
}

export function quickVerdict(seconds: number, peak: number, usual: number, level: LessonLevel) {
  if (peak < usual - QUICK_LOW_POINTS) return 'low';
  return seconds <= DRILL_LIMITS.brakeQuick[level] ? 'hit' : 'slow';
}

export const straightVerdict = (wheel: number, level: LessonLevel) =>
  wheel <= DRILL_LIMITS.brakeStraight[level] ? 'hit' : 'turning';

const STREAK = 3;

/** Three hits in a row tighten the level, three misses loosen it. Void attempts do not count. */
export function lessonLevel(attempts: readonly LessonAttempt[], start: LessonLevel = 1) {
  let level: LessonLevel = start;
  let hits = 0;
  let misses = 0;
  for (const a of attempts) {
    if (!isCounted(a)) continue;
    hits = isHit(a) ? hits + 1 : 0;
    misses = isHit(a) ? 0 : misses + 1;
    if (hits === STREAK) {
      level = Math.min(3, level + 1) as LessonLevel;
      hits = 0;
    }
    if (misses === STREAK) {
      level = Math.max(1, level - 1) as LessonLevel;
      misses = 0;
    }
  }
  return level;
}

export interface LessonScore {
  counted: number;
  hits: number;
  /** Mean absolute deviation in points; null without pedal targets. */
  meanError: number | null;
  /** Mean signed deviation: positive = tends to press too much. */
  bias: number | null;
  best: LessonAttempt | null;
  /** Error of the last three minus the first three (negative = improving). */
  trend: number | null;
}

const deviationOf = (a: LessonAttempt): number | null =>
  a.target === null || a.measured === null ? null : a.measured - a.target;

const mean = (v: readonly number[]) => v.reduce((s, x) => s + x, 0) / v.length;

export function lessonScore(attempts: readonly LessonAttempt[]): LessonScore {
  const counted = attempts.filter(isCounted);
  const withTarget = counted.filter((a) => deviationOf(a) !== null);
  const deviations = withTarget.map((a) => deviationOf(a) as number);
  const errors = deviations.map(Math.abs);
  const best = withTarget.reduce<LessonAttempt | null>(
    (b, a) => (!b || Math.abs(deviationOf(a)!) < Math.abs(deviationOf(b)!) ? a : b),
    null,
  );
  return {
    counted: counted.length,
    hits: counted.filter(isHit).length,
    meanError: errors.length ? mean(errors) : null,
    bias: deviations.length ? mean(deviations) : null,
    best,
    trend: errors.length >= 4 ? mean(errors.slice(-3)) - mean(errors.slice(0, 3)) : null,
  };
}

export const STEP_TARGETS = [20, 50, 80, 100] as const;

/**
 * Next straight-line target: each level once in random order without repeating the last one,
 * then the one with the biggest error.
 */
export function nextStepTarget(
  attempts: readonly LessonAttempt[],
  random: () => number,
): (typeof STEP_TARGETS)[number] {
  const counted = attempts.filter((a) => !a.voidReason);
  const last = counted.at(-1)?.target;
  const pending = STEP_TARGETS.filter((t) => !counted.some((a) => a.target === t));
  if (pending.length > 0) {
    const pool = pending.filter((t) => t !== last);
    const from = pool.length ? pool : pending;
    return from[Math.min(from.length - 1, Math.floor(random() * from.length))]!;
  }
  const worst = (t: number) =>
    Math.max(...counted.filter((a) => a.target === t).map((a) => Math.abs(deviationOf(a) ?? 0)));
  return [...STEP_TARGETS].filter((t) => t !== last).sort((a, b) => worst(b) - worst(a))[0]!;
}

/** Peak target: a multiple of 10 in 30..100, never more than 10 points under the usual peak. */
export function peakTarget(suggested: number, usual: number): number | null {
  if (usual < 30) return null;
  const floor = Math.ceil((usual - 10) / 10) * 10;
  const rounded = Math.round(suggested / 10) * 10;
  return Math.min(100, Math.max(30, floor, rounded));
}

export type LessonPhase = 'waiting' | 'armed' | 'measuring' | 'done';

/** The lesson in progress, as the frame carries it. */
export interface LiveLesson {
  exercise: LessonExercise;
  /** Null on the straight. */
  cornerId: string | null;
  voice?: LessonVoice;
  phase: LessonPhase;
  /** Target pedal %, null for the release exercise or before a step is armed. */
  target: number | null;
  level: LessonLevel;
  tolerance: Tolerance;
  attempts: LessonAttempt[];
  /** Counted attempts that finish the lesson. */
  planned: number;
  startedAt: number;
  score: LessonScore;
}

export interface LessonStart {
  exercise: LessonExercise;
  /** Required for the corner exercises. */
  cornerId?: string;
  equipment?: LessonEquipment;
  voice?: LessonVoice;
  /** Desired peak %, still kept close to the usual one. */
  target?: number;
  reps?: number;
}

export type LessonRefusal =
  | 'notDriving'
  | 'race'
  | 'noCorner'
  | 'noReference'
  | 'noBraking'
  | 'noSteering'
  | 'noSequence';
export type LessonStartResult = { lesson: LiveLesson } | { refused: LessonRefusal };
