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
  measureBrakeApplications,
  measureRelease,
} from '@gt7/analysis';
import {
  BRAKE_ON_THRESHOLD,
  brakeVerdict,
  isCounted,
  LESSON_CURVE_POINTS,
  type LessonAttempt,
  type LessonEquipment,
  type LessonExercise,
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
  releaseGrade,
  spotVerdict,
  straightVerdict,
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

export interface LessonSample {
  /** Packet id (1/60 s). */
  tick: number;
  /** Driver's pedal 0..1. */
  brake: number;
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

export type LessonOptions = LessonBase &
  (
    | { exercise: 'brakeStep' }
    | { exercise: 'brakePeak'; corner: LessonCorner; lengthM: number; target: number }
    | {
        exercise: 'brakeRelease' | 'brakeSpot' | 'brakeStraight';
        corner: LessonCorner;
        lengthM: number;
      }
    /** `usual`: the peak % of the reference lap in that corner. */
    | { exercise: 'brakeQuick'; corner: LessonCorner; lengthM: number; usual: number }
  );

export class LessonRunner {
  readonly exercise: LessonExercise;
  readonly reps: number;
  readonly attempts: LessonAttempt[] = [];

  #opts: LessonOptions;
  #tracker: CornerDrillTracker | null;
  #phase: LessonPhase = 'waiting';
  #target: number | null = null;
  #buffer: BrakeSample[] = [];
  #prevTick: number | null = null;
  #armedTick = 0;
  #released = 0;
  #quietUntil = 0;
  /** Where the first braking of a `brakeSpot` lesson started (m). */
  #markM: number | null = null;
  /** Curve of the braking being judged. */
  #last: { curve: number[]; durationS: number } | null = null;

  constructor(opts: LessonOptions) {
    this.#opts = opts;
    this.exercise = opts.exercise;
    this.reps = opts.reps ?? DEFAULT_REPS;
    this.#tracker =
      opts.exercise === 'brakeStep'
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
      cornerId: this.#opts.exercise === 'brakeStep' ? null : this.#opts.corner.id,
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
    return braking ? this.#record(null, null, reason) : null;
  }

  /** Feeds one packet; returns the attempt it finished, if any. */
  step(s: LessonSample): LessonAttempt | null {
    if (this.#phase === 'done') return null;
    const gap = this.#prevTick === null ? 1 : s.tick - this.#prevTick;
    this.#prevTick = s.tick;
    if (!s.driving) return this.cancel('interrupted');
    if (gap < 0 || gap > MAX_GAP_TICKS) return this.cancel('packets');
    return this.#tracker ? this.#stepCorner(s, gap) : this.#stepStraight(s);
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
    if (!application) return this.#record(null, null, 'noBraking');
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
    // shortest signed distance on the loop: negative = braked before the mark
    const { lengthM } = this.#opts;
    const half = lengthM / 2;
    const offset = ((((at - this.#markM + half) % lengthM) + lengthM) % lengthM) - half;
    return this.#record(a.peak, spotVerdict(offset, this.level), null, {
      value: Math.round(offset * 10) / 10,
      strict: spotVerdict(offset, 3) === 'hit',
    });
  }

  /** How much the wheel was turned when the pedal got to its peak. */
  #straight(buffer: readonly BrakeSample[], a: BrakeApplication): LessonAttempt {
    const at = buffer.find((x) => x.tick >= a.startTick && x.brake >= a.peak * 0.95);
    if (typeof at?.steering !== 'number') return this.#record(null, null, 'noBraking');
    const most = buffer.reduce((m, x) => Math.max(m, Math.abs(x.steering ?? 0)), 0);
    // a pass that never turned the wheel braked straight
    const wheel = most < MIN_TURN_RAD ? 0 : Math.abs(at.steering) / most;
    return this.#record(a.peak, straightVerdict(wheel, this.level), null, {
      value: Math.round(wheel * 100) / 100,
      strict: straightVerdict(wheel, 3) === 'hit',
    });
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
    extra: { strict?: boolean; reapply?: boolean; value?: number } = {},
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

const sampleOf = (s: LessonSample): BrakeSample => ({
  tick: s.tick,
  brake: s.brake,
  steering: s.steering,
  distanceM: s.distanceM,
});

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
