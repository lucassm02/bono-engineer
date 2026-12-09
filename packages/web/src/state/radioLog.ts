/**
 * Playback log of the radio, web side: every decision of the engine and every attempt to play it
 * (started, failed and why, ended, interrupted) goes to the server, which keeps one file per day.
 * Only the device that is the radio output logs, so a second screen does not duplicate lines.
 */

import {
  createPlaybackTracker,
  decisionLogEntry,
  gateLogEntry,
  type PlaybackTiming,
  type RadioDecision,
  type RadioLogEntry,
  type RadioSpeech,
} from '@gt7/shared';
import { request } from '../analysis/api.ts';
import { live } from '../live/liveStore.ts';
import { useUi } from './uiStore.ts';

const FLUSH_MS = 3000;
/** Entries kept while the server cannot be reached. */
const MAX_BUFFER = 600;
const BATCH = 200;

let buffer: RadioLogEntry[] = [];
let scheduled = false;
let active = false;
let gate: { open: boolean; reason: string } | null = null;

const origin = () => ({
  at: Date.now(),
  source: 'web' as const,
  session: live.frame?.sessionId ?? null,
});

/** Whether this device is the radio output right now (set before every engine step). */
export function setRadioLogActive(on: boolean): void {
  active = on;
}

function push(entry: RadioLogEntry): void {
  if (useUi.getState().source !== 'server') return;
  buffer.push(entry);
  if (buffer.length > MAX_BUFFER) buffer = buffer.slice(-MAX_BUFFER);
  scheduleFlush();
}

function scheduleFlush(): void {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => void flushRadioLog(), FLUSH_MS);
}

export function logRadioDecision(decision: RadioDecision): void {
  if (active) push(decisionLogEntry(decision, origin()));
}

/** The output became available or blocked; only changes are logged. */
export function logRadioGate(open: boolean, reason: string): void {
  if (!active || (gate?.open === open && gate.reason === reason)) return;
  gate = { open, reason };
  push(gateLogEntry(open, reason, origin()));
}

export async function flushRadioLog(): Promise<void> {
  scheduled = false;
  if (!buffer.length) return;
  const batch = buffer.slice(0, BATCH);
  buffer = buffer.slice(batch.length);
  try {
    await request('POST', '/api/radio/log', { entries: batch });
  } catch {
    // the server is not reachable: keep them for the next flush
    buffer = [...batch, ...buffer].slice(-MAX_BUFFER);
  }
  if (buffer.length) scheduleFlush();
}

/** Follows one spoken decision through the audio (see `createPlaybackTracker`). */
export function trackRadioPlayback(speech: RadioSpeech, timing: PlaybackTiming) {
  return createPlaybackTracker(
    speech,
    timing,
    (entry) => {
      if (active) push(entry);
    },
    origin,
    () => performance.now(),
  );
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void flushRadioLog();
  });
}
