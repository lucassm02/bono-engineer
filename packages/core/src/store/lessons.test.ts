import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LessonRecord } from '@gt7/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, importBackup } from '../backup/backup.ts';
import { Gt7Store } from './store.ts';

const lesson = (id: string, change: Partial<LessonRecord> = {}): LessonRecord => ({
  id,
  sessionId: 's1',
  trackId: null,
  cornerId: null,
  carCode: 42,
  exercise: 'brakeStep',
  equipment: 'wheel',
  levelEnd: 1,
  attempts: [
    {
      n: 1,
      target: 60,
      measured: 58,
      verdict: 'hit',
      voidReason: null,
      curve: [10, 58, 0],
      durationS: 0.9,
    },
  ],
  startedAt: 1000,
  endedAt: 2000,
  ...change,
});

describe('stored lessons', () => {
  const dirs: string[] = [];
  const stores: Gt7Store[] = [];
  const open = () => {
    const dir = mkdtempSync(join(tmpdir(), 'lessons-'));
    dirs.push(dir);
    const store = Gt7Store.open(dir);
    stores.push(store);
    return { dir, store };
  };
  afterEach(async () => {
    for (const store of stores.splice(0)) await store.close();
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('keeps the curves, lists newest first and filters by exercise', () => {
    const { store } = open();
    store.saveLesson(lesson('a'));
    store.saveLesson(lesson('b', { exercise: 'brakePeak', startedAt: 5000 }));
    store.saveLesson(lesson('a', { endedAt: 3000 }));
    expect(store.listLessons().map((l) => l.id)).toEqual(['b', 'a']);
    expect(store.listLessons({ exercise: 'brakeStep' })).toEqual([lesson('a', { endedAt: 3000 })]);
  });

  it('keeps a straight lesson when its track is deleted, not a corner one', () => {
    const { store } = open();
    store.saveLesson(lesson('straight', { trackId: 't1' }));
    store.saveLesson(lesson('corner', { trackId: 't1', cornerId: 'T1' }));
    store.deleteTrack('t1');
    expect(store.listLessons().map((l) => [l.id, l.trackId])).toEqual([['straight', null]]);
  });

  it('goes with the backup', async () => {
    const a = open();
    a.store.saveLesson(lesson('a'));
    const file = join(a.dir, 'backup.bono');
    const meta = { appName: 'test', appVersion: '1' };
    await createBackup(a.store, { laps: true, settings: false, recordings: false }, file, meta);
    const b = open();
    await importBackup(b.store, file, { mode: 'merge', settings: false }, meta);
    expect(b.store.listLessons()).toEqual([lesson('a')]);
  });
});
