import { describe, expect, it } from 'vitest';
import type { CornerLossReport } from './analysis.ts';
import {
  driverProfile,
  lessonEffect,
  pickFocusLaps,
  raceDebrief,
  suggestLesson,
} from './coaching-plan.ts';
import type { SessionEvent } from './domain.ts';

const lap = (id: string, timeMs: number, startedAt = 0) => ({ id, timeMs, startedAt });

describe('pickFocusLaps', () => {
  it('takes the typical recent lap against the reference', () => {
    const own = [
      lap('a', 90_000, 1),
      lap('b', 91_000, 2),
      lap('c', 92_000, 3),
      lap('d', 120_000, 4),
    ];
    const got = pickFocusLaps(own, [lap('r', 88_000)]);
    expect(got?.typical.id).toBe('b');
    expect(got?.reference.id).toBe('r');
    expect(got?.isReference).toBe(true);
  });

  it('uses the own best without a reference and needs two laps', () => {
    const two = [lap('a', 90_000, 1), lap('b', 91_000, 2)];
    expect(pickFocusLaps(two, [])).toMatchObject({
      typical: { id: 'b' },
      reference: { id: 'a' },
      isReference: false,
    });
    expect(pickFocusLaps([lap('a', 90_000)], [])).toBeNull();
  });
});

describe('suggestLesson', () => {
  const report = (kinds: string[]): CornerLossReport =>
    ({
      rows: [
        {
          cornerId: 'T5',
          name: null,
          lossMs: 300,
          reasons: kinds.map((kind) => ({ kind, message: kind })),
        },
      ],
    }) as unknown as CornerLossReport;

  it('maps the cause to a module and falls back to the whole corner', () => {
    expect(suggestLesson(report(['noTrailBraking']))).toMatchObject({
      module: 3,
      exercise: 'brakeRelease',
      cornerId: 'T5',
    });
    expect(suggestLesson(report(['gearChoice', 'coasting']))?.module).toBe(5);
    expect(suggestLesson(report([]))?.module).toBe(6);
    expect(suggestLesson({ rows: [] } as unknown as CornerLossReport)).toBeNull();
  });
});

describe('raceDebrief', () => {
  const laps = [95_000, 90_000, 90_100, 90_200, 96_000, 90_600, 90_700].map((timeMs, i) => ({
    number: i + 1,
    timeMs,
    valid: i !== 4,
  }));
  const events = [{ kind: 'impact', lap: 5 } as SessionEvent];

  it('finds the laps that cost time, with the impact, leaving the start out', () => {
    const d = raceDebrief(laps, events);
    expect(d.lostLaps).toEqual([{ lap: 5, lostMs: 5600, invalid: true, impacts: 1 }]);
    expect(d.invalidLaps).toBe(1);
    expect(d.impactLaps).toEqual([5]);
    expect(d.bestMs).toBe(90_000);
  });

  it('says nothing about fade with few laps', () => {
    expect(raceDebrief(laps.slice(0, 3), []).fadeMs).toBeNull();
  });
});

describe('lessonEffect', () => {
  it('compares the medians and needs two laps on each side', () => {
    expect(lessonEffect([300, 500, 400], [100, 200])).toEqual({
      beforeMs: 400,
      afterMs: 150,
      beforeLaps: 3,
      afterLaps: 2,
    });
    expect(lessonEffect([300], [100, 200])).toBeNull();
  });
});

describe('driverProfile', () => {
  const now = 100 * 24 * 3600_000;
  const day = 24 * 3600_000;
  const hit = { verdict: 'hit', target: 50, measured: 50 };
  const miss = { verdict: 'far', target: 50, measured: 90 };

  it('groups attempts and spread by week, skipping empty ones', () => {
    const lessons = [
      { exercise: 'brakeStep', attempts: [hit, miss], startedAt: now - day },
      { exercise: 'brakeRelease', attempts: [hit], startedAt: now - 15 * day },
    ] as unknown as Parameters<typeof driverProfile>[0];
    const p = driverProfile(lessons, [{ startedAt: now - day, spreadMs: 400 }], now);
    expect(p.weeks.map((w) => w.weeksAgo)).toEqual([2, 0]);
    expect(p.weeks[1]!.skills.braking).toEqual({ hits: 1, counted: 2 });
    expect(p.weeks[1]!.spreadMs).toBe(400);
    expect(p.weeks[0]!.skills.release).toEqual({ hits: 1, counted: 1 });
  });
});
