import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RADIO_LOG_MAX_ENTRIES, type RadioLogEntry } from '@gt7/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RADIO_LOG_KEEP_DAYS, RadioLog } from './radio-log.ts';

const NOON = new Date(2026, 11, 8, 12, 0, 0).getTime();

const decision = (at: number, seq: number): RadioLogEntry => ({
  ev: 'decision',
  at,
  source: 'web',
  seq,
  t: 1000 * seq,
  lap: 2,
  distanceM: 100,
  mode: 'race',
  phase: 'timedLap',
  ruleId: 'tyresWear',
  priority: 'instruction',
  key: 'k',
  outcome: 'discarded',
  reason: 'menu aberto',
});

describe('RadioLog', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'bono-radio-log-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes one line per entry in the file of the day and reads them back', () => {
    const log = new RadioLog(dir, () => NOON);
    expect(log.append([decision(NOON, 1), decision(NOON + 1000, 2)])).toBe(2);
    expect(log.files().map((f) => f.day)).toEqual(['2026-12-08']);
    expect(log.read().map((e) => (e as { seq: number }).seq)).toEqual([1, 2]);
    expect(log.read('2026-12-08', 1).map((e) => (e as { seq: number }).seq)).toEqual([2]);
  });

  it('drops what is not an entry and oversized entries', () => {
    const log = new RadioLog(dir, () => NOON);
    const huge = { ...decision(NOON, 3), label: 'x'.repeat(5000) };
    const written = log.append([{ ev: 'other', at: NOON, source: 'web' }, 'text', null, huge]);
    expect(written).toBe(0);
    expect(log.files()).toEqual([]);
  });

  it('caps one request at the maximum number of entries', () => {
    const log = new RadioLog(dir, () => NOON);
    const many = Array.from({ length: RADIO_LOG_MAX_ENTRIES + 20 }, (_, i) => decision(NOON, i));
    expect(log.append(many)).toBe(RADIO_LOG_MAX_ENTRIES);
  });

  it('splits entries across days by their own time', () => {
    const log = new RadioLog(dir, () => NOON);
    log.append([decision(NOON - 24 * 3600_000, 1), decision(NOON, 2)]);
    expect(log.files().map((f) => f.day)).toEqual(['2026-12-08', '2026-12-07']);
  });

  it('removes the days past the retention on the first write of a day', () => {
    const log = new RadioLog(dir, () => NOON);
    const old = join(log.dir, 'radio-2026-11-01.jsonl');
    log.append([decision(NOON, 1)]);
    writeFileSync(old, '{}\n');
    utimesSync(old, new Date(2026, 10, 1), new Date(2026, 10, 1));
    expect(RADIO_LOG_KEEP_DAYS).toBeLessThan(37);
    const fresh = new RadioLog(dir, () => NOON);
    fresh.append([decision(NOON, 2)]);
    expect(fresh.files().map((f) => f.day)).toEqual(['2026-12-08']);
  });

  it('ignores half-written lines and unsafe day names', () => {
    const log = new RadioLog(dir, () => NOON);
    log.append([decision(NOON, 1)]);
    writeFileSync(
      join(log.dir, 'radio-2026-12-08.jsonl'),
      `{"ev":"decision"\n${JSON.stringify(decision(NOON, 2))}\n`,
    );
    expect(log.read().map((e) => (e as { seq: number }).seq)).toEqual([2]);
    expect(log.read('../../etc/passwd')).toEqual([]);
  });
});
