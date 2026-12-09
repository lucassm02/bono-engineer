import { describe, expect, it } from 'vitest';
import { PIT_NEXT_LAP, PIT_THIS_LAP } from './phrases.ts';
import { plannedPitRule } from './planned-pit.ts';
import { radioHarness } from './testing.ts';
import type { RadioRule } from './types.ts';

const race = (t: number) => ({
  state: 'racing' as const,
  startedAt: t - 30_000,
  totalLaps: 10,
  position: 4,
  cars: 12,
  startPosition: 5,
  gained: 1,
  impacts: 0,
  lastChange: null,
});

const scheduledRule: RadioRule<Set<string>> = {
  id: 'scheduled',
  priority: 'feedback',
  modes: ['race'],
  init: () => new Set(),
  evaluate(ctx, done) {
    const index = Math.floor((ctx.t - ctx.contextStartT) / 1000);
    if (index >= 8) return [];
    const key = `call-${index}`;
    if (done.has(key)) return [];
    return [
      {
        key,
        utterance: key,
        label: key,
        evidence: {},
        ...(index >= 5 ? { importance: 'high' as const } : {}),
      },
    ];
  },
  delivered(candidate, done) {
    done.add(candidate.key);
  },
};

function setLap(h: ReturnType<typeof radioHarness>, lap: number) {
  h.sim.lap = lap;
  h.sim.lapStartT = h.sim.t;
}

describe('race speech budget and strategy', () => {
  it('allows three routine calls, two extra important calls and the planned stop at full budget', () => {
    const h = radioHarness({ mode: 'race' }, { rules: [scheduledRule, plannedPitRule] });
    h.sim.race = race(h.sim.t);
    h.sim.lapStartT -= 30_000;
    h.run(9000);
    expect(h.said()).toEqual(['call-0', 'call-1', 'call-2', 'call-5', 'call-6']);
    const discarded = h.engine.log.filter((d) => d.outcome === 'discarded');
    expect(discarded.map((d) => [d.key, d.reason])).toEqual([
      ['call-3', 'cota normal de corrida'],
      ['call-4', 'cota normal de corrida'],
      ['call-7', 'cota total de corrida'],
    ]);
    expect(discarded[0]?.evidence).toMatchObject({ routineUsed: 3, totalUsed: 3, totalLimit: 5 });

    h.sim.plannedStops = [2];
    h.run(1000);
    setLap(h, 2);
    h.run(4000);
    expect(h.said().slice(5)).toEqual([PIT_THIS_LAP]);
    expect(h.spoken.at(-1)?.decision.evidence).toMatchObject({
      importance: 'protected',
      plannedLap: 2,
    });

    h.sim.race = race(h.sim.t + 60_000);
    h.sim.plannedStops = [];
    h.run(2000);
    expect(h.said().slice(6)).toEqual(['call-0', 'call-1']);
  });

  it('announces the approach and the actual lap once each and honours an updated plan', () => {
    const h = radioHarness({ mode: 'race' }, { rules: [plannedPitRule] });
    h.sim.race = race(h.sim.t);
    h.sim.plannedStops = [2, 4];
    h.run(3000);
    setLap(h, 2);
    h.run(3000);
    setLap(h, 3);
    h.sim.plannedStops = [2, 5];
    h.run(3000);
    setLap(h, 4);
    h.run(3000);
    expect(h.spoken.map((s) => [s.decision.lap, s.utterance])).toEqual([
      [1, PIT_NEXT_LAP],
      [2, PIT_THIS_LAP],
      [4, PIT_NEXT_LAP],
    ]);
  });

  it('expires at the line and records the largest available window when braking blocked it', () => {
    const h = radioHarness({ mode: 'race' }, { rules: [plannedPitRule] });
    h.sim.race = race(h.sim.t);
    h.sim.plannedStops = [2];
    h.sim.brake = 0.5;
    setLap(h, 2);
    h.run(3000);
    setLap(h, 3);
    h.sim.brake = 0;
    h.run(3000);
    expect(h.said()).toEqual([]);
    expect(h.engine.log).toContainEqual(
      expect.objectContaining({
        key: '2:this',
        reason: 'sem janela livre',
        evidence: expect.objectContaining({ clipMinMs: 1000, availableMs: 0, neededMs: 1600 }),
      }),
    );
  });

  it('stays quiet in the pits and after the planned stop already happened', () => {
    const h = radioHarness({ mode: 'race' }, { rules: [plannedPitRule] });
    h.sim.race = race(h.sim.t);
    h.sim.plannedStops = [2];
    setLap(h, 2);
    h.sim.stint = { number: 1, inPits: true };
    h.run(1000);
    h.sim.stint = { number: 2, inPits: false };
    h.run(3000);
    expect(h.said()).toEqual([]);
  });

  it('keeps a single panel notice while muted and retries a failed pit reminder once', () => {
    const h = radioHarness({ mode: 'race' }, { rules: [plannedPitRule] });
    h.sim.race = race(h.sim.t);
    h.sim.plannedStops = [2];
    setLap(h, 2);
    h.run(2000, { audio: 'off' });
    expect(h.outcomes('plannedPit')).toEqual([['panel', 'sem áudio local']]);

    h.run(50, { audio: 'ready' });
    h.engine.playbackFailed();
    h.run(1000);
    h.engine.playbackFailed();
    h.run(2000);
    expect(h.said()).toEqual([PIT_THIS_LAP, PIT_THIS_LAP]);
  });
});
