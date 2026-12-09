/**
 * Playback log of the radio: one line per decision of the engine (what should be said, when, and
 * why it was not) and one per attempt to play it (started, failed with the reason, ended,
 * interrupted). Written by the web adapter and by the Discord adapter, stored by the server as
 * one JSON line each, so timing and failures can be calibrated afterwards. Pure data.
 */

import type { RadioDecision, RadioSpeech } from './types.ts';

/** Who played (or tried to play) the call. */
export type RadioLogSource = 'web' | 'discord';

/** Most entries one request may carry. */
export const RADIO_LOG_MAX_ENTRIES = 200;

export type RadioPlaybackStatus = 'started' | 'failed' | 'ended' | 'stopped';

interface RadioLogBase {
  /** Wall clock (epoch ms) when the entry was made. */
  at: number;
  source: RadioLogSource;
  /** Session of the latest frame, when there was one. */
  session?: string;
}

/** The engine decided something (spoken, kept on the panel, discarded or suppressed). */
export interface RadioLogDecision extends RadioLogBase {
  ev: 'decision';
  seq: number;
  /** Frame time (ms) of the decision. */
  t: number;
  lap: number;
  distanceM: number | null;
  mode: RadioDecision['mode'];
  phase: RadioDecision['phase'];
  ruleId: string;
  priority: RadioDecision['priority'];
  key: string;
  outcome: RadioDecision['outcome'];
  reason?: string;
  utterance?: RadioDecision['utterance'];
  label?: string;
  /** How long the call takes to play, when it has audio. */
  durationMs?: number | null;
  cornerId?: string;
  evidence?: RadioDecision['evidence'];
}

/** What happened to a spoken decision when the adapter tried to play it. */
export interface RadioLogPlayback extends RadioLogBase {
  ev: 'playback';
  /** `seq` of the decision this belongs to. */
  seq: number;
  ruleId: string;
  key: string;
  status: RadioPlaybackStatus;
  /** Why it failed or was stopped. */
  reason?: string;
  /** Duration the engine counted on (ms). */
  expectedMs?: number;
  /** Time (ms) the call actually played (ended / stopped). */
  elapsedMs?: number;
  /** Age (ms) of the frame when the call was decided. */
  frameAgeMs?: number;
  /** Delay (ms) the output adds before the sound is heard (device or Discord margin). */
  outputLatencyMs?: number;
  speedKmh?: number;
  /** Distance (m) the car covers between the frame and the sound (age + output delay). */
  lagM?: number;
}

/** The output became available or blocked (muted, menu open, voice not loaded, bot not in channel). */
export interface RadioLogGate extends RadioLogBase {
  ev: 'gate';
  open: boolean;
  reason: string;
}

export type RadioLogEntry = RadioLogDecision | RadioLogPlayback | RadioLogGate;

/** Where and when an entry was made. */
export interface RadioLogOrigin {
  at: number;
  source: RadioLogSource;
  session?: string | null;
}

const origin = ({ at, source, session }: RadioLogOrigin): RadioLogBase => ({
  at,
  source,
  ...(session ? { session } : {}),
});

export function decisionLogEntry(d: RadioDecision, from: RadioLogOrigin): RadioLogDecision {
  return {
    ev: 'decision',
    ...origin(from),
    seq: d.seq,
    t: d.t,
    lap: d.lap,
    distanceM: d.distanceM,
    mode: d.mode,
    phase: d.phase,
    ruleId: d.ruleId,
    priority: d.priority,
    key: d.key,
    outcome: d.outcome,
    ...(d.reason ? { reason: d.reason } : {}),
    ...(d.utterance ? { utterance: d.utterance } : {}),
    ...(d.label ? { label: d.label } : {}),
    ...(d.durationMs !== undefined ? { durationMs: d.durationMs } : {}),
    ...(d.cornerId ? { cornerId: d.cornerId } : {}),
    ...(d.evidence ? { evidence: d.evidence } : {}),
  };
}

export interface PlaybackLogInput extends RadioLogOrigin {
  decision: Pick<RadioDecision, 'seq' | 'ruleId' | 'key'>;
  status: RadioPlaybackStatus;
  reason?: string;
  expectedMs?: number;
  elapsedMs?: number;
  frameAgeMs?: number;
  outputLatencyMs?: number;
  speedKmh?: number;
}

const rounded = (value: number) => Math.round(value);

export function playbackLogEntry(input: PlaybackLogInput): RadioLogPlayback {
  const { decision, status, reason, expectedMs, elapsedMs, frameAgeMs, outputLatencyMs, speedKmh } =
    input;
  const lagMs = (frameAgeMs ?? 0) + (outputLatencyMs ?? 0);
  return {
    ev: 'playback',
    ...origin(input),
    seq: decision.seq,
    ruleId: decision.ruleId,
    key: decision.key,
    status,
    ...(reason ? { reason } : {}),
    ...(expectedMs !== undefined ? { expectedMs: rounded(expectedMs) } : {}),
    ...(elapsedMs !== undefined ? { elapsedMs: rounded(elapsedMs) } : {}),
    ...(frameAgeMs !== undefined ? { frameAgeMs: rounded(frameAgeMs) } : {}),
    ...(outputLatencyMs !== undefined ? { outputLatencyMs: rounded(outputLatencyMs) } : {}),
    ...(speedKmh !== undefined ? { speedKmh: rounded(speedKmh) } : {}),
    ...(speedKmh !== undefined && lagMs > 0
      ? { lagM: Math.round(((speedKmh / 3.6) * lagMs) / 100) / 10 }
      : {}),
  };
}

export function gateLogEntry(open: boolean, reason: string, from: RadioLogOrigin): RadioLogGate {
  return { ev: 'gate', ...origin(from), open, reason };
}

/** How late the call is relative to the frame that asked for it. */
export interface PlaybackTiming {
  /** Age (ms) of the frame when the call was decided. */
  frameAgeMs: number;
  /** Delay (ms) the output adds before the sound is heard. */
  outputLatencyMs: number;
  speedKmh: number;
}

/**
 * Follows one spoken decision through the audio: the adapter calls `started`, `failed`, `ended`
 * or `stopped` as each happens and the tracker emits the matching entry with the timings.
 */
export function createPlaybackTracker(
  speech: Pick<RadioSpeech, 'decision' | 'durationMs'>,
  timing: PlaybackTiming,
  emit: (entry: RadioLogPlayback) => void,
  origin: () => RadioLogOrigin,
  clock: () => number,
) {
  let startedAt: number | null = null;
  const write = (step: Pick<PlaybackLogInput, 'status'> & Partial<PlaybackLogInput>) =>
    emit(
      playbackLogEntry({
        ...origin(),
        decision: speech.decision,
        expectedMs: speech.durationMs,
        ...timing,
        ...step,
      }),
    );
  const elapsed = () => (startedAt === null ? undefined : clock() - startedAt);
  return {
    started() {
      startedAt = clock();
      write({ status: 'started' });
    },
    failed(reason: string) {
      write({ status: 'failed', reason });
    },
    ended() {
      write({ status: 'ended', elapsedMs: elapsed() });
    },
    stopped(reason: string) {
      write({ status: 'stopped', reason, elapsedMs: elapsed() });
    },
  };
}

/** Whether a value received by the server looks like an entry (shape only, not content). */
export function isRadioLogEntry(value: unknown): value is RadioLogEntry {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    (e.ev === 'decision' || e.ev === 'playback' || e.ev === 'gate') &&
    typeof e.at === 'number' &&
    Number.isFinite(e.at) &&
    (e.source === 'web' || e.source === 'discord')
  );
}
