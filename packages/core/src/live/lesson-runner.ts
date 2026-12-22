/**
 * Conducts one braking lesson (spec 22): picks the target, finds the attempt in the 60 Hz stream and
 * judges it. Corner exercises take the pass by position from {@link CornerDrillTracker}.
 *
 * Pure and deterministic: fed one sample per packet, randomness is injected. Speech, screen,
 * off-track and contact detection belong to the caller, which can {@link LessonRunner.cancel} an
 * attempt.
 */

import {
  type BrakeApplication,
  type BrakeSample,
  type CornerSample,
  coastS,
  entryCorrections,
  measureBrakeApplications,
  measureRelease,
  throttleRamp,
  wheelOnGasS,
} from '@gt7/analysis';
import {
  BASELINE_PASSES,
  BRAKE_ON_THRESHOLD,
  blockVerdict,
  brakeVerdict,
  changeVerdict,
  coastVerdict,
  DRILL_LIMITS,
  gasSteerVerdict,
  isCounted,
  LESSON_CURVE_POINTS,
  type LessonAttempt,
  type LessonEquipment,
  type LessonExercise,
  type LessonLevel,
  type LessonPhase,
  type LessonVoice,
  type LessonVoidReason,
  type LiveLesson,
  lessonLevel,
  lessonScore,
  lessonTolerance,
  nextStepTarget,
  quickVerdict,
  RELEASE_LIMITS,
  rampVerdict,
  releaseGrade,
  spotVerdict,
  stintVerdict,
  straightVerdict,
  turnVerdict,
} from '@gt7/shared';
import { CornerDrillTracker, type DrillCornerInput } from './corner-drill.ts';

const HZ = 60;
const ARM_MIN_KMH = 100;
const ARM_MAX_LATERAL_G = 0.3;
/** The braking must start this long after the target is given. */
const ANSWER_TICKS = 6 * HZ;
/** Quiet time after an attempt before the next straight-line target. */
const REARM_TICKS = 3 * HZ;
/** Released this long = the braking is over. */
const RELEASED_TICKS = 9;
const MAX_GAP_TICKS = 6;
/** A step held for less than this is not judged. */
const MIN_HELD_S = 0.4;
const DEFAULT_REPS = 5;
/** Under this the wheel was never really turned. */
const MIN_TURN_RAD = 0.1;
/** Lighter than this is not a braking point of the lap, and it must lead into a corner this near. */
const MARK_MIN_PEAK = 0.3;
const MARK_REACH_M = 250;

export interface LessonSample {
  /** Packet id (1/60 s). */
  tick: number;
  /** Driver's pedal 0..1. */
  brake: number;
  /** Driver's throttle 0..1. */
  throttle?: number;
  steering: number | null;
  /** Lap distance in m, when the track is known. */
  distanceM: number | null;
  speedKmh: number;
  lateralG: number;
  /** On track and not paused. */
  driving: boolean;
  /** Epoch ms. */
  at: number;
}

export interface LessonCorner extends DrillCornerInput {
  apexM: number;
}

interface LessonBase {
  equipment: LessonEquipment;
  voice?: LessonVoice;
  startedAt: number;
  reps?: number;
  random?: () => number;
}

/** Drills about turning and leaving the corner (spec 24). */
type CornerTechnique = 'turnOnce' | 'gasSteer' | 'shortCoast' | 'gasRamp' | 'fullCorner';

export type LessonOptions = LessonBase &
  (
    | { exercise: 'brakeStep' }
    | { exercise: 'brakePeak'; corner: LessonCorner; lengthM: number; target: number }
    | {
        exercise: 'brakeRelease' | 'brakeSpot' | 'brakeStraight' | CornerTechnique;
        corner: LessonCorner;
        lengthM: number;
      }
    /** `usual`: the peak % of the reference lap in that corner. */
    | { exercise: 'brakeQuick'; corner: LessonCorner; lengthM: number; usual: number }
    /** `corner` spans the whole sequence; `reference` is the reference lap through it. */
    | {
        exercise: 'cornerBlock';
        corner: LessonCorner;
        lengthM: number;
        reference: { timeMs: number; exitKmh: number };
      }
    | { exercise: 'trackMarks'; corners: readonly LessonCorner[]; lengthM: number }
    /** Judged lap by lap, see {@link LessonRunner.lapDone}. */
    | { exercise: 'steadyStint' }
    | { exercise: 'oneChange'; corner: LessonCorner; lengthM: number }
  );

export class LessonRunner {
  readonly exercise: LessonExercise;
  readonly reps: number;
  readonly attempts: LessonAttempt[] = [];

  #opts: LessonOptions;
  #tracker: CornerDrillTracker | null;
  #phase: LessonPhase = 'waiting';
  #target: number | null = null;
  #buffer: CornerSample[] = [];
  #prevTick: number | null = null;
  #armedTick = 0;
  #released = 0;
  #quietUntil = 0;
  /** Where the first braking of a `brakeSpot` lesson started (m). */
  #markM: number | null = null;
  /** `trackMarks`: where each corner's braking started, and which were repeated. */
  #marks = new Map<string, number>();
  #repeated = new Set<string>();
  /** `steadyStint`: the lap that sets the pace. `oneChange`: the passes before the change. */
  #paceMs: number | null = null;
  #baseline: number[] = [];
  /** `steadyStint`: the car was hit on the lap being driven. */
  #touched = false;
  /** Curve of the braking being judged. */
  #last: { curve: number[]; durationS: number } | null = null;

  constructor(opts: LessonOptions) {
    this.#opts = opts;
    this.exercise = opts.exercise;
    // a whole lap ends when every braking was repeated, see #stepTrack
    this.reps = opts.exercise === 'trackMarks' ? opts.corners.length : (opts.reps ?? DEFAULT_REPS);
    this.#tracker = !('corner' in opts)
      ? null
      : new CornerDrillTracker({
          corner: opts.corner,
          lengthM: opts.lengthM,
          startedAt: opts.startedAt,
        });
    if (opts.exercise === 'brakePeak') this.#target = opts.target;
  }

  get phase(): LessonPhase {
    return this.#phase;
  }

  /** Target pedal %, null for the release exercise or before the first step is armed. */
  get target(): number | null {
    return this.#target;
  }

  get level() {
    return lessonLevel(this.attempts);
  }

  get equipment(): LessonEquipment {
    return this.#opts.equipment;
  }

  /** The lesson as the frame carries it: without the pedal curves. */
  frame(): LiveLesson {
    const level = this.level;
    return {
      exercise: this.exercise,
      cornerId: 'corner' in this.#opts ? this.#opts.corner.id : null,
      voice: this.#opts.voice ?? 'all',
      phase: this.#phase,
      target: this.#target,
      level,
      tolerance: lessonTolerance(this.#opts.equipment, level),
      attempts: this.attempts.map(({ curve: _, durationS: __, ...a }) => a),
      planned: this.reps,
      startedAt: this.#opts.startedAt,
      score: lessonScore(this.attempts),
    };
  }

  /** The lesson with the curve of each braking. */
  detail(): LiveLesson {
    return { ...this.frame(), attempts: [...this.attempts] };
  }

  /** Voids the attempt in progress (off track, contact). */
  cancel(reason: LessonVoidReason = 'interrupted'): LessonAttempt | null {
    const braking = this.#buffer.some((s) => s.brake >= BRAKE_ON_THRESHOLD);
    this.#clear();
    this.#tracker?.reset();
    if (reason === 'contact' && this.exercise === 'steadyStint') this.#touched = true;
    return braking ? this.#record(null, null, reason) : null;
  }

  /** Feeds one packet; returns the attempt it finished, if any. */
  step(s: LessonSample): LessonAttempt | null {
    if (this.#phase === 'done') return null;
    const gap = this.#prevTick === null ? 1 : s.tick - this.#prevTick;
    this.#prevTick = s.tick;
    if (!s.driving) return this.cancel('interrupted');
    if (gap < 0 || gap > MAX_GAP_TICKS) return this.cancel('packets');
    if (this.#tracker) return this.#stepCorner(s, gap);
    if (this.exercise === 'steadyStint') return null;
    return this.exercise === 'trackMarks' ? this.#stepTrack(s) : this.#stepStraight(s);
  }

  #stepStraight(s: LessonSample): LessonAttempt | null {
    const on = s.brake >= BRAKE_ON_THRESHOLD;
    if (this.#phase === 'waiting') {
      const ready =
        s.tick >= this.#quietUntil &&
        !on &&
        s.speedKmh >= ARM_MIN_KMH &&
        Math.abs(s.lateralG) < ARM_MAX_LATERAL_G;
      if (ready) {
        this.#target ??= nextStepTarget(this.attempts, this.#opts.random ?? Math.random);
        this.#phase = 'armed';
        this.#armedTick = s.tick;
      }
      return null;
    }
    if (this.#phase === 'armed') {
      if (on) this.#phase = 'measuring';
      else {
        // no answer: same target on the next straight
        if (s.tick - this.#armedTick > ANSWER_TICKS) this.#phase = 'waiting';
        return null;
      }
    }
    this.#buffer.push(sampleOf(s));
    this.#released = on ? 0 : this.#released + 1;
    if (this.#released < RELEASED_TICKS) return null;

    const application = longest(this.#buffer);
    this.#last = application ? curveOf(this.#buffer, application) : null;
    this.#clear();
    // a touch of the pedal is not an answer
    if (!application) return null;
    this.#quietUntil = s.tick + REARM_TICKS;
    if (application.heldS < MIN_HELD_S) {
      return this.#record(null, null, 'short');
    }
    return this.#judge(application.sustained);
  }

  /** A finished lap; only `steadyStint` is judged by it. */
  lapDone(timeMs: number, valid: boolean): LessonAttempt | null {
    if (this.exercise !== 'steadyStint' || this.#phase === 'done') return null;
    const touched = this.#touched;
    this.#touched = false;
    if (touched || !valid) return this.#record(null, null, touched ? 'contact' : 'invalidLap');
    if (this.#paceMs === null) {
      this.#paceMs = timeMs;
      return this.#record(null, 'mark', null);
    }
    const delta = (timeMs - this.#paceMs) / 1000;
    return this.#record(null, stintVerdict(delta, this.level), null, {
      value: Math.round(delta * 100) / 100,
      strict: stintVerdict(delta, 3) === 'hit',
    });
  }

  /** Every braking of the lap: the first one in a corner marks it, the next one repeats it. */
  #stepTrack(s: LessonSample): LessonAttempt | null {
    const opts = this.#opts;
    if (opts.exercise !== 'trackMarks' || s.distanceM === null) return null;
    const on = s.brake >= BRAKE_ON_THRESHOLD;
    if (!on && this.#buffer.length === 0) return null;
    this.#phase = 'measuring';
    this.#buffer.push(sampleOf(s));
    this.#released = on ? 0 : this.#released + 1;
    if (this.#released < RELEASED_TICKS) return null;

    const buffer = this.#buffer;
    const application = longest(buffer);
    this.#clear();
    // dabs and trail touches are not braking points
    if (!application || application.peak < MARK_MIN_PEAK) return null;
    const at = buffer.find((x) => x.tick === application.startTick)?.distanceM;
    if (typeof at !== 'number') return null;
    const { lengthM } = opts;
    const ahead = (m: number) => (((m - at) % lengthM) + lengthM) % lengthM;
    const corner = opts.corners.find(
      (c) => ahead(c.entryM) <= MARK_REACH_M || ahead(c.exitM) <= c.exitM - c.entryM,
    );
    if (!corner) return null;
    this.#last = curveOf(buffer, application);
    const mark = this.#marks.get(corner.id);
    if (mark === undefined) {
      this.#marks.set(corner.id, at);
      return this.#record(application.peak, 'mark', null, { cornerId: corner.id });
    }
    if (this.#repeated.has(corner.id)) {
      // third time around: everything that could be repeated was
      this.#last = null;
      this.#phase = 'done';
      return null;
    }
    this.#repeated.add(corner.id);
    const offset = signedOffset(at, mark, lengthM);
    const judge = (level: LessonLevel) => markVerdict(offset, level);
    return this.#record(application.peak, judge(this.level), null, {
      cornerId: corner.id,
      value: Math.round(offset * 10) / 10,
      strict: judge(3) === 'hit',
    });
  }

  #stepCorner(s: LessonSample, gap: number): LessonAttempt | null {
    const tracker = this.#tracker!;
    if (s.distanceM === null) return null;
    this.#buffer.push(sampleOf(s));
    const pass = tracker.step({
      distanceM: s.distanceM,
      dtMs: (gap * 1000) / HZ,
      speedKmh: s.speedKmh,
      brake: s.brake,
      at: s.at,
    });
    if (!pass) {
      const where = tracker.frame().phase;
      if (where === 'away') this.#clear();
      else this.#phase = where === 'in' ? 'measuring' : 'armed';
      return null;
    }
    const buffer = this.#buffer;
    this.#clear();
    const application = longest(buffer);
    this.#last = application ? curveOf(buffer, application) : null;
    if (this.#opts.exercise === 'oneChange') {
      const peak = application?.peak ?? null;
      if (this.#baseline.length < BASELINE_PASSES) {
        this.#baseline.push(pass.timeMs);
        return this.#record(peak, 'mark', null);
      }
      const usual = [...this.#baseline].sort((a, b) => a - b)[BASELINE_PASSES >> 1]!;
      const delta = (pass.timeMs - usual) / 1000;
      return this.#record(peak, changeVerdict(delta, this.level), null, {
        value: Math.round(delta * 100) / 100,
        strict: changeVerdict(delta, 3) === 'hit',
      });
    }
    if (this.#opts.exercise === 'cornerBlock') {
      const { timeMs, exitKmh } = this.#opts.reference;
      const delta = (pass.timeMs - timeMs) / 1000;
      const judge = (level: LessonLevel) => blockVerdict(delta, pass.exitSpeedKmh - exitKmh, level);
      return this.#record(application?.peak ?? null, judge(this.level), null, {
        value: Math.round(delta * 100) / 100,
        strict: judge(3) === 'hit',
      });
    }
    switch (this.#opts.exercise) {
      case 'turnOnce':
      case 'gasSteer':
      case 'shortCoast':
      case 'gasRamp':
        return this.#technique(this.#opts.exercise, buffer, application);
    }
    if (!application) return this.#record(null, null, 'noBraking');
    if (this.#opts.exercise === 'fullCorner') {
      return this.#full(buffer, application, pass.timeMs);
    }
    if (this.#opts.exercise === 'brakePeak') return this.#judge(application.peak);
    if (this.#opts.exercise === 'brakeSpot') return this.#spot(buffer, application);
    if (this.#opts.exercise === 'brakeQuick') {
      const { timeToPeakS, peak } = application;
      const { usual } = this.#opts;
      const at = (level: 1 | 2 | 3) =>
        quickVerdict(timeToPeakS, Math.round(peak * 100), usual, level);
      return this.#record(peak, at(this.level), null, {
        value: Math.round(timeToPeakS * 100) / 100,
        strict: at(3) === 'hit',
      });
    }
    if (this.#opts.exercise === 'brakeStraight') return this.#straight(buffer, application);
    if (this.#opts.exercise !== 'brakeRelease') return null;
    const facts = measureRelease(buffer, application, {
      apexM: this.#opts.corner.apexM,
      lengthM: this.#opts.lengthM,
    });
    if (!facts) return this.#record(null, null, 'noBraking');
    const grade = releaseGrade(facts, this.level);
    const strict = releaseGrade(facts, 3) === 'good';
    const reapply =
      grade === 'abrupt' &&
      facts.reapply > RELEASE_LIMITS.maxReapply &&
      facts.maxDrop <= RELEASE_LIMITS.maxDrop[this.level];
    return this.#record(application.peak, grade, null, { strict, reapply });
  }

  /** How far from the first braking point this one started. */
  #spot(buffer: readonly BrakeSample[], a: BrakeApplication): LessonAttempt {
    const at = buffer.find((x) => x.tick === a.startTick)?.distanceM;
    if (typeof at !== 'number' || this.#opts.exercise !== 'brakeSpot') {
      return this.#record(null, null, 'noBraking');
    }
    if (this.#markM === null) {
      this.#markM = at;
      return this.#record(a.peak, 'mark', null);
    }
    const offset = signedOffset(at, this.#markM, this.#opts.lengthM);
    return this.#record(a.peak, spotVerdict(offset, this.level), null, {
      value: Math.round(offset * 10) / 10,
      strict: spotVerdict(offset, 3) === 'hit',
    });
  }

  /** How much the wheel was turned when the pedal got to its peak. */
  #straight(buffer: readonly CornerSample[], a: BrakeApplication): LessonAttempt {
    const wheel = wheelAtPeak(buffer, a);
    if (wheel === null) return this.#record(null, null, 'noBraking');
    return this.#record(a.peak, straightVerdict(wheel, this.level), null, {
      value: Math.round(wheel * 100) / 100,
      strict: straightVerdict(wheel, 3) === 'hit',
    });
  }

  /** One turning or exit criterion of the pass. */
  #technique(
    exercise: Exclude<CornerTechnique, 'fullCorner'>,
    buffer: readonly CornerSample[],
    application: BrakeApplication | undefined,
  ): LessonAttempt {
    const peak = application?.peak ?? null;
    const corner = this.#geometry();
    let value: number;
    let at: (level: LessonLevel) => LessonAttempt['verdict'];
    if (exercise === 'turnOnce') {
      const changes = entryCorrections(buffer, corner);
      if (changes === null) return this.#record(null, null, 'noTurn');
      value = changes;
      at = (level) => turnVerdict(changes, level);
    } else if (exercise === 'gasSteer') {
      const seconds = wheelOnGasS(buffer, corner);
      if (seconds === null) return this.#record(null, null, 'noTurn');
      value = seconds;
      at = (level) => gasSteerVerdict(seconds, level);
    } else if (exercise === 'shortCoast') {
      if (!application) return this.#record(null, null, 'noBraking');
      const seconds = coastS(buffer);
      if (seconds === null) return this.#record(null, null, 'noThrottle');
      value = seconds;
      at = (level) => coastVerdict(seconds, level);
    } else {
      const ramp = throttleRamp(buffer);
      if (!ramp) return this.#record(null, null, 'noThrottle');
      value = ramp.maxDrop;
      at = (level) => rampVerdict(ramp.maxDrop, ramp.maxJump, level);
    }
    return this.#record(peak, at(this.level), null, {
      value: Math.round(value * 100) / 100,
      strict: at(3) === 'hit',
    });
  }

  /** Every criterion on the same pass: the first one missed is the correction. */
  #full(
    buffer: readonly CornerSample[],
    application: BrakeApplication,
    timeMs: number,
  ): LessonAttempt {
    const corner = this.#geometry();
    const wheel = wheelAtPeak(buffer, application);
    const release = measureRelease(buffer, application, corner);
    const changes = entryCorrections(buffer, corner);
    const onGas = wheelOnGasS(buffer, corner);
    const coast = coastS(buffer);
    const ramp = throttleRamp(buffer);
    if (wheel === null || !release || changes === null || onGas === null) {
      return this.#record(null, null, 'noTurn');
    }
    if (coast === null || !ramp) return this.#record(null, null, 'noThrottle');
    const at = (level: LessonLevel): LessonAttempt['verdict'] => {
      const grade = releaseGrade(release, level);
      const checks: LessonAttempt['verdict'][] = [
        straightVerdict(wheel, level),
        grade === 'good' ? 'hit' : grade,
        turnVerdict(changes, level),
        gasSteerVerdict(onGas, level),
        coastVerdict(coast, level),
        rampVerdict(ramp.maxDrop, ramp.maxJump, level),
      ];
      return checks.find((v) => v !== 'hit') ?? 'hit';
    };
    return this.#record(application.peak, at(this.level), null, {
      value: Math.round(timeMs / 10) / 100,
      strict: at(3) === 'hit',
    });
  }

  #geometry(): { apexM: number; lengthM: number } {
    const opts = this.#opts;
    if (!('corner' in opts)) throw new Error('No single corner in this exercise');
    return { apexM: opts.corner.apexM, lengthM: opts.lengthM };
  }

  #judge(pedal: number): LessonAttempt {
    const measured = Math.round(pedal * 100);
    const tolerance = lessonTolerance(this.#opts.equipment, this.level);
    const narrowest = lessonTolerance(this.#opts.equipment, 3);
    return this.#record(measured / 100, brakeVerdict(this.#target!, measured, tolerance), null, {
      strict: brakeVerdict(this.#target!, measured, narrowest) === 'hit',
    });
  }

  #record(
    pedal: number | null,
    verdict: LessonAttempt['verdict'],
    voidReason: LessonVoidReason | null,
    extra: { strict?: boolean; reapply?: boolean; value?: number; cornerId?: string } = {},
  ): LessonAttempt {
    const attempt: LessonAttempt = {
      n: this.attempts.length + 1,
      target: this.#target,
      measured: pedal === null ? null : Math.round(pedal * 100),
      verdict,
      voidReason,
      ...(extra.strict === undefined ? {} : { strict: extra.strict }),
      ...(extra.reapply ? { reapply: true } : {}),
      ...(extra.value === undefined ? {} : { value: extra.value }),
      ...(extra.cornerId ? { cornerId: extra.cornerId } : {}),
      ...(this.#last ?? {}),
    };
    this.#last = null;
    this.attempts.push(attempt);
    // the next step gets a new target; a void one is asked again
    if (this.exercise === 'brakeStep' && !voidReason) this.#target = null;
    if (this.attempts.filter(isCounted).length >= this.reps) this.#phase = 'done';
    return attempt;
  }

  #clear(): void {
    this.#buffer = [];
    this.#released = 0;
    if (this.#phase !== 'done') this.#phase = 'waiting';
  }
}

const sampleOf = (s: LessonSample): CornerSample => ({
  tick: s.tick,
  brake: s.brake,
  throttle: s.throttle ?? 0,
  steering: s.steering,
  distanceM: s.distanceM,
});

/** The wheel when the pedal got to its peak, as a fraction of the most turned in the pass. */
function wheelAtPeak(samples: readonly CornerSample[], a: BrakeApplication): number | null {
  const at = samples.find((x) => x.tick >= a.startTick && x.brake >= a.peak * 0.95);
  if (typeof at?.steering !== 'number') return null;
  const most = samples.reduce((m, x) => Math.max(m, Math.abs(x.steering ?? 0)), 0);
  // a pass that never turned the wheel braked straight
  return most < MIN_TURN_RAD ? 0 : Math.abs(at.steering) / most;
}

/** Shortest signed distance on the loop from the mark: negative = braked before it. */
function signedOffset(at: number, mark: number, lengthM: number): number {
  const half = lengthM / 2;
  return ((((at - mark + half) % lengthM) + lengthM) % lengthM) - half;
}

const markVerdict = (offsetM: number, level: LessonLevel) => {
  if (Math.abs(offsetM) <= DRILL_LIMITS.trackMarks[level]) return 'hit';
  return offsetM < 0 ? 'earlier' : 'later';
};

/** The pedal over one braking, thinned to at most LESSON_CURVE_POINTS. */
function curveOf(samples: readonly BrakeSample[], a: { startTick: number; durationS: number }) {
  const end = a.startTick + Math.round(a.durationS * HZ);
  const pedal = samples.filter((x) => x.tick >= a.startTick && x.tick <= end).map((x) => x.brake);
  const points = Math.min(LESSON_CURVE_POINTS, pedal.length);
  const curve = Array.from({ length: points }, (_, i) =>
    Math.round(pedal[Math.round((i * (pedal.length - 1)) / Math.max(1, points - 1))]! * 100),
  );
  return { curve, durationS: Math.round(a.durationS * 100) / 100 };
}

/** The braking that counts in a buffer: the longest one. */
function longest(samples: readonly BrakeSample[]) {
  return measureBrakeApplications(samples).sort((a, b) => b.durationS - a.durationS)[0];
}
