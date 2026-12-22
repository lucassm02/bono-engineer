import { generateLaps } from '@gt7/protocol';
import type { LiveFrame, TelemetryPacket, Track } from '@gt7/shared';
import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../util/ids.ts';
import { MemoryEngineContext } from './context.ts';
import { LiveEngine } from './live-engine.ts';

const FRAME_MS = 1000 / 60;
const T0 = 1_700_000_000_000;

describe('training lesson in the live engine', () => {
  const gen = generateLaps({ profile: 'pro', seed: 11, laps: 3, format: 'A' });

  function run(
    packets: TelemetryPacket[],
    onFirstLap?: (e: LiveEngine, c: MemoryEngineContext) => void,
  ) {
    const ctx = new MemoryEngineContext({ idFactory: sequentialIds('t') });
    const engine = new LiveEngine({ context: ctx, idFactory: sequentialIds('x') });
    const frames: LiveFrame[] = [];
    let laps = 0;
    engine.on('frame', (f) => frames.push(f));
    engine.on('lapCompleted', () => {
      if (++laps === 1) onFirstLap?.(engine, ctx);
    });
    for (const [i, p] of packets.entries()) engine.push(p, T0 + i * FRAME_MS);
    return { engine, frames };
  }

  const withCorner = (engine: LiveEngine, ctx: MemoryEngineContext) => {
    const track: Track = [...ctx.tracks.values()][0]!;
    const L = track.lengthM;
    ctx.tracks.set(track.id, {
      ...track,
      corners: [
        {
          id: 'T1',
          index: 0,
          name: null,
          entryM: L * 0.3,
          apexM: L * 0.32,
          exitM: L * 0.34,
          direction: 'left',
        },
      ],
    });
    engine.refreshTrack();
  };

  it('refuses to start when nobody is driving, or without a track', () => {
    const idle = new LiveEngine({ context: new MemoryEngineContext() });
    expect(idle.startLesson({ exercise: 'brakeStep' })).toEqual({ refused: 'notDriving' });
    const { engine } = run(gen.packets.slice(0, 600));
    expect(engine.startLesson({ exercise: 'brakePeak', cornerId: 'T1' })).toEqual({
      refused: 'noCorner',
    });
  });

  it('runs a straight line lesson in the frames and ends it with the session', () => {
    let started = false;
    const { engine, frames } = run(gen.packets, (e) => {
      started = 'lesson' in e.startLesson({ exercise: 'brakeStep' });
    });
    expect(started).toBe(true);
    expect(frames.some((f) => f.lesson?.phase === 'armed')).toBe(true);
    expect(engine.lesson?.exercise).toBe('brakeStep');
    engine.endSession('manual');
    expect(engine.lesson).toBeNull();
  });

  it('judges the passes through a corner and replaces the corner drill', () => {
    const { engine } = run(gen.packets, (e, ctx) => {
      withCorner(e, ctx);
      e.startCornerDrill('T1');
      expect(e.startLesson({ exercise: 'brakeRelease', cornerId: 'T1' })).toHaveProperty('lesson');
      expect(e.drill).toBeNull();
    });
    expect(engine.lesson?.cornerId).toBe('T1');
    expect(engine.lesson?.attempts.length).toBeGreaterThan(0);
  });
  it('stores a lesson with attempts, with the pedal curve the frames leave out', () => {
    let saved: MemoryEngineContext | null = null;
    const { engine, frames } = run(gen.packets, (e, ctx) => {
      saved = ctx;
      e.startLesson({ exercise: 'brakeStep' });
    });
    expect(engine.lesson?.attempts.some((a) => (a.curve?.length ?? 0) > 2)).toBe(true);
    expect(frames.at(-1)?.lesson?.attempts.some((a) => a.curve)).toBe(false);
    engine.stopLesson();
    const [record] = [...saved!.lessons.values()];
    expect(record).toMatchObject({ exercise: 'brakeStep', cornerId: null, equipment: 'wheel' });
    expect(record!.attempts.every((a) => (a.curve?.length ?? 0) <= 80)).toBe(true);
  });
});
