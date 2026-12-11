import type { LiveCornerPass } from '../live.ts';
import { type ClosedLap, closeLaps, newBook, repeatedCornerGain } from './coaching.ts';
import {
  attentionCornerSegment,
  cornerSegment,
  PACE_FASTER,
  PACE_RECOVERED,
  PACE_SLOWER,
  PACE_STABLE,
  RACE_CORNER_CAUTION,
  RACE_CORNER_FOCUS,
  RACE_FINAL_LAP,
  RACE_SECTOR_GAINS,
  tenthsAmount,
  YOU_IMPROVED_HERE,
} from './phrases.ts';
import { cornerNumber } from './rules.ts';
import type { RadioCandidate, RadioRule, RadioRuleContext } from './types.ts';

const BASELINE_LAPS = 3;
const CONFIRM_LAPS = 2;
const PACE_MIN_MS = 500;
const PACE_RELATIVE_THRESHOLD = 0.005;
const SECTOR_PACE_MIN_MS = 150;
const LAP_OUTLIER_FRACTION = 0.08;
/** Even six laps leave fewer than five usable laps before the final lap. */
const SPRINT_MAX_LAPS = 6;
const CORNER_MIN_LOSS_MS = 200;
const FEEDBACK_MIN_LAPS = 2;
const FEEDBACK_MAX_AGE_MS = 20_000;
const SPRINT_PACE_MAX_AGE_MS = 45_000;
const QUIET_AFTER_ALERT_MS = 12_000;
const LONG_RACE_MIN_LAPS = 8;
const STABLE_QUIET_MS = 45_000;
const FOCUS_REACTION_MS = 2000;
const FOCUS_PREFERRED_LEAD_MS = 8000;
const FOCUS_EARLIEST_LEAD_MS = 20_000;
const FOCUS_FINAL_LAP_PAIR_MS = 10_000;
const FOCUS_SEGMENT_M = 100;

type PaceDirection = 'slower' | 'faster';
interface FeedbackState {
  book: ReturnType<typeof newBook>;
  stint: number | null;
  skipLap: number | null;
  laps: ClosedLap[];
  impacts: number[];
  segmentSpeed: Map<number, number>;
  lastCallLap: number;
  lastPace: PaceDirection | null;
  paceReferenceMs: number | null;
  paceBeforeDropMs: number | null;
  stableReported: boolean;
  sectorReported: boolean;
  lastFocus: string | null;
  pending: { candidate: RadioCandidate; expiresT: number } | null;
}

const medianOfThree = (times: number[]) => [...times].sort((a, b) => a - b)[1]!;

function paceDirection(referenceMs: number, deltas: number[]): PaceDirection | null {
  const threshold = Math.max(PACE_MIN_MS, referenceMs * PACE_RELATIVE_THRESHOLD);
  // A large outlier is more likely to be an interruption than a change of sustainable pace.
  if (deltas.some((delta) => Math.abs(delta) > referenceMs * LAP_OUTLIER_FRACTION)) return null;
  return deltas.every((d) => d >= threshold)
    ? 'slower'
    : deltas.every((d) => d <= -threshold)
      ? 'faster'
      : null;
}

function paceFeedback(baseline: ClosedLap[], recent: ClosedLap[], anchorMs: number | null) {
  if (baseline.length !== BASELINE_LAPS || recent.length !== CONFIRM_LAPS) return null;
  const referenceMs = anchorMs ?? medianOfThree(baseline.map((lap) => lap.lapMs));
  const deltas = recent.map((lap) => lap.lapMs - referenceMs);
  const direction = paceDirection(referenceMs, deltas);
  return direction ? { direction, referenceMs, meanDeltaMs: (deltas[0]! + deltas[1]!) / 2 } : null;
}

/** A short race can confirm a change across sectors in two consecutive clean laps. */
function sprintPaceFeedback(recent: ClosedLap[]) {
  const [prior, current] = recent;
  if (
    !prior ||
    !current ||
    current.lap !== prior.lap + 1 ||
    prior.sectorsMs.length < 2 ||
    prior.sectorsMs.length !== current.sectorsMs.length
  )
    return null;

  const referenceMs = prior.lapMs;
  const meanDeltaMs = current.lapMs - referenceMs;
  const direction = paceDirection(referenceMs, [meanDeltaMs]);
  if (!direction) return null;
  const sign = direction === 'slower' ? 1 : -1;
  let supportingSectors = 0;
  for (const [i, priorMs] of prior.sectorsMs.entries()) {
    const threshold = Math.max(SECTOR_PACE_MIN_MS, priorMs * PACE_RELATIVE_THRESHOLD);
    const delta = (current.sectorsMs[i]! - priorMs) * sign;
    if (delta <= -threshold) return null;
    if (delta >= threshold) supportingSectors++;
  }
  return supportingSectors >= 2 ? { direction, referenceMs, meanDeltaMs, supportingSectors } : null;
}

function cornerLoss(
  latest: LiveCornerPass,
  earlier: LiveCornerPass,
  baseline: ClosedLap[],
): number | null {
  const times = baseline.map((lap) => lap.passes.get(latest.cornerId)?.zoneTimeMs);
  if (times.length === BASELINE_LAPS && times.every((time) => time !== undefined)) {
    const target = medianOfThree(times);
    if (latest.zoneTimeMs !== undefined && earlier.zoneTimeMs !== undefined)
      return Math.min(latest.zoneTimeMs - target, earlier.zoneTimeMs - target);
  }
  if (
    latest.referenceLapId &&
    latest.referenceLapId === earlier.referenceLapId &&
    latest.cause &&
    latest.cause.kind === earlier.cause?.kind &&
    latest.cause.confidence !== 'low' &&
    earlier.cause.confidence !== 'low' &&
    latest.timeLostMs !== null &&
    earlier.timeLostMs !== null
  )
    return Math.min(latest.timeLostMs, earlier.timeLostMs);
  return null;
}

function cornerFeedback(baseline: ClosedLap[], recent: ClosedLap[]) {
  const [prior, current] = recent;
  if (!prior || !current) return null;
  const candidates = [];
  for (const pass of current.passes.values()) {
    const previous = prior.passes.get(pass.cornerId);
    const number = cornerNumber(pass.cornerId);
    if (!previous || number === null || pass.incomparable || previous.incomparable) continue;
    const lossMs = cornerLoss(pass, previous, baseline);
    const event = pass.event && pass.event.kind === previous.event?.kind ? pass.event.kind : null;
    if ((lossMs ?? 0) < CORNER_MIN_LOSS_MS && !event) continue;
    candidates.push({ cornerId: pass.cornerId, number, lossMs, event });
  }
  return candidates.sort((a, b) => (b.lossMs ?? 0) - (a.lossMs ?? 0))[0] ?? null;
}

function stablePace(laps: ClosedLap[]): number | null {
  const window = laps.slice(-BASELINE_LAPS);
  if (window.length !== BASELINE_LAPS || window.at(-1)!.lap - window[0]!.lap !== BASELINE_LAPS - 1)
    return null;
  const times = window.map((lap) => lap.lapMs);
  const spreadMs = Math.max(...times) - Math.min(...times);
  return spreadMs <= Math.max(400, medianOfThree(times) * 0.004) ? spreadMs : null;
}

function sectorGain(ctx: RadioRuleContext, recent: ClosedLap[]): RadioCandidate | null {
  const [prior, current] = recent;
  if (
    !prior ||
    !current ||
    prior.lap + 1 !== current.lap ||
    prior.sectorsMs.length !== current.sectorsMs.length ||
    current.sectorsMs.length < 2
  )
    return null;
  const gains = current.sectorsMs.map((ms, index) => ({ index, ms: prior.sectorsMs[index]! - ms }));
  const best = gains.sort((a, b) => b.ms - a.ms)[0];
  if (!best || best.ms < 400 || (best.index >= 2 && best.index !== gains.length - 1)) return null;
  const prefix =
    best.index === gains.length - 1 ? RACE_SECTOR_GAINS[2] : RACE_SECTOR_GAINS[best.index]!;
  const amount = tenthsAmount(best.ms / 100);
  const utterance = [prefix, amount];
  if (ctx.utteranceMs(utterance) === null) return null;
  return {
    key: `sector:${current.lap}`,
    utterance,
    label: `${prefix} ${amount}`,
    evidence: { lap: current.lap, sector: best.index + 1, gainMs: best.ms },
    needsFreeWindow: true,
    priority: 'summary',
  };
}

/** One short pace or corner call once a pattern is confirmed across clean laps of this stint. */
export const raceFeedbackRule: RadioRule<FeedbackState> = {
  id: 'raceFeedback',
  priority: 'feedback',
  modes: ['race'],
  requires: ['lapTiming'],
  init: () => ({
    book: newBook(),
    stint: null,
    skipLap: null,
    laps: [],
    impacts: [],
    segmentSpeed: new Map(),
    lastCallLap: -Infinity,
    lastPace: null,
    paceReferenceMs: null,
    paceBeforeDropMs: null,
    stableReported: false,
    sectorReported: false,
    lastFocus: null,
    pending: null,
  }),
  evaluate(ctx, state) {
    const { frame, t } = ctx;
    const stint = frame.stint?.number ?? 1;
    if (state.stint !== stint) {
      const skipLap = state.stint === null ? null : frame.lap.lap;
      Object.assign(state, raceFeedbackRule.init(), {
        stint,
        skipLap,
        stableReported: state.stableReported,
        sectorReported: state.sectorReported,
      });
    }
    if (frame.stint?.inPits || frame.pitTyreChange) {
      state.skipLap = frame.lap.lap;
      state.pending = null;
      return [];
    }
    if (frame.lap.finished || frame.race?.state === 'finished') return [];

    if (frame.distanceM !== null && ctx.approachSpeedKmh >= 30) {
      const segment = Math.floor(frame.distanceM / FOCUS_SEGMENT_M);
      const speed = state.segmentSpeed.get(segment) ?? ctx.approachSpeedKmh;
      state.segmentSpeed.set(segment, speed + (ctx.approachSpeedKmh - speed) * 0.05);
    }

    const impactAt = frame.race?.lastImpactAt;
    if (impactAt !== undefined && state.impacts.at(-1) !== impactAt)
      state.impacts = [...state.impacts, impactAt].slice(-8);

    const closed = closeLaps(ctx, state.book);
    if (closed) {
      state.pending = null;
      const lineAt = frame.lap.startedAt ?? t;
      const impacted = state.impacts.some((at) => at >= closed.startedAt && at < lineAt);
      if (
        !closed.valid ||
        closed.lap <= 1 ||
        closed.lap === state.skipLap ||
        closed.lapMs <= 0 ||
        impacted
      ) {
        state.laps = [];
        return [];
      }
      state.laps = [...state.laps, closed].slice(-(BASELINE_LAPS + CONFIRM_LAPS));
      const baseline = state.laps.slice(0, -CONFIRM_LAPS);
      const recent = state.laps.slice(-CONFIRM_LAPS);
      const totalLaps = frame.race?.totalLaps ?? frame.lap.totalLaps;
      const sprint = totalLaps !== null && totalLaps > 0 && totalLaps <= SPRINT_MAX_LAPS;
      const pace = sprint
        ? sprintPaceFeedback(recent)
        : paceFeedback(baseline, recent, state.paceReferenceMs);
      const focus = cornerFeedback(baseline, recent);
      const gain = repeatedCornerGain(state.laps.slice(0, -1), closed);
      const bigLoss = (focus?.lossMs ?? 0) >= 450;
      const slower = pace?.direction === 'slower';
      const importantPace =
        slower && Math.abs(pace.meanDeltaMs) >= Math.max(750, pace.referenceMs * 0.008);
      if (!focus) state.lastFocus = null;
      if (
        closed.lap - state.lastCallLap >=
        (bigLoss || gain || importantPace ? 1 : FEEDBACK_MIN_LAPS)
      ) {
        let candidate: RadioCandidate | null = null;
        const sector = state.sectorReported ? null : sectorGain(ctx, recent);
        if (
          bigLoss &&
          focus &&
          focus.cornerId !== state.lastFocus &&
          focus.cornerId !== gain?.from
        ) {
          const corner = attentionCornerSegment(focus.number);
          candidate = {
            key: `focus:${closed.lap}`,
            utterance: [corner, RACE_CORNER_FOCUS],
            alternatives: [corner],
            label: `${corner} ${RACE_CORNER_FOCUS}`,
            evidence: { lap: closed.lap, ...focus },
            needsFreeWindow: true,
            importance: 'high',
            weight: Math.min(90, 55 + Math.floor((focus.lossMs ?? 0) / 30)),
          };
        } else if (gain && !importantPace) {
          candidate = {
            key: `gain:${closed.lap}`,
            utterance: [cornerSegment(gain.fromN), YOU_IMPROVED_HERE],
            label: `Você melhorou na ${gain.from}`,
            evidence: { lap: closed.lap, gainCorner: gain.from, gainMs: Math.round(gain.ms) },
            needsFreeWindow: true,
            importance: 'high',
            weight: 65,
          };
        } else if (pace && pace.direction !== state.lastPace) {
          const recovered =
            state.paceBeforeDropMs !== null &&
            pace.referenceMs + pace.meanDeltaMs <= state.paceBeforeDropMs + PACE_MIN_MS;
          const phrase =
            pace.direction === 'slower' ? PACE_SLOWER : recovered ? PACE_RECOVERED : PACE_FASTER;
          candidate = {
            key: `pace:${closed.lap}`,
            utterance: phrase,
            label: phrase,
            evidence: { lap: closed.lap, ...pace },
            needsFreeWindow: true,
            ...(importantPace ? { importance: 'high' as const, weight: 65 } : {}),
          };
        } else if (focus && focus.cornerId !== state.lastFocus) {
          const loss = (focus.lossMs ?? 0) >= CORNER_MIN_LOSS_MS;
          const corner = loss ? attentionCornerSegment(focus.number) : cornerSegment(focus.number);
          const phrase = loss ? RACE_CORNER_FOCUS : RACE_CORNER_CAUTION;
          candidate = {
            key: `focus:${closed.lap}`,
            utterance: [corner, phrase],
            ...(loss ? { alternatives: [corner] } : {}),
            label: `${corner}, ${phrase}`,
            evidence: { lap: closed.lap, ...focus },
            needsFreeWindow: true,
            priority: 'summary',
          };
        } else if (sector) {
          candidate = sector;
        } else if (
          !state.stableReported &&
          totalLaps !== null &&
          totalLaps >= LONG_RACE_MIN_LAPS &&
          closed.lap >= Math.ceil(totalLaps / 2) &&
          frame.lap.lap < totalLaps
        ) {
          const spreadMs = stablePace(state.laps);
          if (spreadMs !== null)
            candidate = {
              key: `stable:${closed.lap}`,
              utterance: PACE_STABLE,
              label: PACE_STABLE,
              evidence: { lap: closed.lap, spreadMs },
              needsFreeWindow: true,
              priority: 'summary',
            };
        }
        if (candidate) {
          const ageMs =
            sprint && candidate.key.startsWith('pace:')
              ? SPRINT_PACE_MAX_AGE_MS
              : FEEDBACK_MAX_AGE_MS;
          const pass =
            focus && candidate.key.startsWith('focus:') ? closed.passes.get(focus.cornerId) : null;
          const brakeM = pass?.referenceBrakePointM ?? pass?.brakePointM;
          if (
            pass &&
            !pass.incomparable &&
            typeof brakeM === 'number' &&
            brakeM >= 0 &&
            brakeM < pass.atM
          ) {
            const utterance = attentionCornerSegment(focus!.number);
            candidate = {
              ...candidate,
              utterance,
              alternatives: [],
              label: utterance,
              evidence: {
                ...candidate.evidence,
                targetLap: frame.lap.lap,
                brakeM,
                scheduledAtMs: t,
                scheduledAtM: frame.distanceM,
              },
            };
          }
          state.pending = {
            candidate,
            expiresT: typeof candidate.evidence.brakeM === 'number' ? Infinity : t + ageMs,
          };
        }
      }
    }

    if (!state.pending) return [];
    let { candidate } = state.pending;
    const brakeM = candidate.evidence.brakeM;
    const scheduled = typeof brakeM === 'number';
    if (scheduled) {
      const distance = frame.distanceM;
      if (
        frame.lap.lap !== candidate.evidence.targetLap ||
        (distance !== null && distance >= brakeM)
      ) {
        state.pending = null;
        return [];
      }
      if (distance === null || frame.car.speedKmh < 30) return [];
      const speed = Math.max(frame.car.speedKmh, ctx.approachSpeedKmh) / 3.6;
      let eta = 0;
      for (let from = distance; from < brakeM; ) {
        const segment = Math.floor(from / FOCUS_SEGMENT_M);
        const to = Math.min(brakeM, (segment + 1) * FOCUS_SEGMENT_M);
        const knownSpeed = state.segmentSpeed.get(segment);
        const segmentSpeed = knownSpeed === undefined ? speed : knownSpeed / 3.6;
        eta += ((to - from) * 1000) / segmentSpeed;
        from = to;
      }
      // The fastest plausible approach controls the deadline if the driver is gaining speed.
      eta = Math.min(eta, ((brakeM - distance) * 1000) / speed);
      if (eta > FOCUS_EARLIEST_LEAD_MS) return [];
      const clipMs = ctx.utteranceMs(candidate.utterance);
      if (clipMs !== null && eta < clipMs + ctx.outputLatencyMs + FOCUS_REACTION_MS) {
        state.pending = null;
        return [];
      }
      const finalLap = frame.race?.totalLaps === frame.lap.lap;
      const finalLapSpoken = ctx.recentSpoken.some(
        (call) => call.ruleId === 'raceFinalLap' && call.lap === frame.lap.lap,
      );
      const pairWithFinalLap = finalLap && !finalLapSpoken && eta >= FOCUS_FINAL_LAP_PAIR_MS;
      // A measured approach directly into the target lets us wait for the preferred lead.
      // With other corners in between, keep the earlier opportunities open.
      if (
        !finalLap &&
        frame.nextCorner &&
        frame.nextCorner.cornerId === candidate.evidence.cornerId &&
        frame.nextCorner.referenceBrakePointM !== null &&
        eta > FOCUS_PREFERRED_LEAD_MS
      )
        return [];
      candidate = {
        ...candidate,
        importance: 'high',
        weight: pairWithFinalLap ? 50 : Math.max(candidate.weight ?? 0, 60),
        deadlineT: t + eta - FOCUS_REACTION_MS,
        evidence: {
          ...candidate.evidence,
          etaToBrakeMs: Math.round(eta),
          earlyWindow: eta > FOCUS_PREFERRED_LEAD_MS,
        },
      };
    }
    if (t >= state.pending.expiresT) {
      state.pending = null;
      return [];
    }
    const recentAlert = ctx.recentSpoken.some(
      (call) =>
        (call.priority === 'critical' ||
          call.priority === 'strategy' ||
          (!scheduled && call.ruleId === 'raceFinalLap')) &&
        t - call.t < QUIET_AFTER_ALERT_MS,
    );
    const stable = state.pending.candidate.key.startsWith('stable:');
    const last = ctx.recentSpoken.at(-1);
    return recentAlert || (stable && last && t - last.t < STABLE_QUIET_MS) ? [] : [candidate];
  },
  delivered(candidate, state, _ctx, outcome) {
    const evidence = candidate.evidence;
    if (typeof evidence?.lap === 'number') state.lastCallLap = evidence.lap;
    if (typeof evidence?.cornerId === 'string') state.lastFocus = evidence.cornerId;
    if (evidence?.direction === 'slower' || evidence?.direction === 'faster') {
      state.lastPace = evidence.direction;
      if (typeof evidence.referenceMs === 'number' && typeof evidence.meanDeltaMs === 'number') {
        state.paceReferenceMs = evidence.referenceMs + evidence.meanDeltaMs;
        if (evidence.direction === 'slower') state.paceBeforeDropMs = evidence.referenceMs;
        if (candidate.utterance === PACE_RECOVERED) state.paceBeforeDropMs = null;
      }
    }
    if (candidate.key.startsWith('stable:') && outcome === 'spoken') state.stableReported = true;
    if (candidate.key.startsWith('sector:') && outcome === 'spoken') state.sectorReported = true;
    state.pending = null;
  },
  interrupt(state) {
    state.book = newBook();
    state.pending = null;
    state.laps = [];
    state.lastPace = null;
    state.paceReferenceMs = null;
    state.paceBeforeDropMs = null;
  },
};

/** A single useful call even when the race generates no alerts or pace changes. */
export const raceFinalLapRule: RadioRule<{ delivered: boolean }> = {
  id: 'raceFinalLap',
  priority: 'summary',
  modes: ['race'],
  init: () => ({ delivered: false }),
  evaluate(ctx, state) {
    const { frame } = ctx;
    const race = frame.race;
    if (
      state.delivered ||
      race?.state !== 'racing' ||
      race.totalLaps < 2 ||
      frame.lap.lap !== race.totalLaps ||
      frame.lap.finished ||
      frame.stint?.inPits ||
      frame.pitTyreChange ||
      frame.car.speedKmh < 30
    )
      return [];
    const last = ctx.recentSpoken.at(-1);
    if (last && ctx.t - last.t < QUIET_AFTER_ALERT_MS) return [];
    return [
      {
        key: 'final',
        label: RACE_FINAL_LAP,
        utterance: RACE_FINAL_LAP,
        importance: 'high',
        weight: 55,
        evidence: { lap: frame.lap.lap, totalLaps: race.totalLaps },
        needsFreeWindow: true,
      },
    ];
  },
  delivered(_candidate, state) {
    state.delivered = true;
  },
};
