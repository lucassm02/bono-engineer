import { MAX_PLANNED_LAP, MAX_PLANNED_STOPS } from '@gt7/shared';
import { describe, expect, it } from 'vitest';
import { moveStop, resizeStops, stopsSummary } from './pitStops.ts';

describe('resizeStops', () => {
  it('starts a plan with the first stop a few laps in', () => {
    expect(resizeStops([], 1)).toEqual([5]);
    expect(resizeStops([], 3)).toEqual([5, 10, 15]);
  });
  it('keeps the laps already chosen and adds after the last', () => {
    expect(resizeStops([6, 12], 3)).toEqual([6, 12, 17]);
  });
  it('cuts the extra stops and clears with zero', () => {
    expect(resizeStops([6, 12, 18], 2)).toEqual([6, 12]);
    expect(resizeStops([6, 12], 0)).toEqual([]);
  });
  it('never goes past the limits', () => {
    expect(resizeStops([], 99)).toHaveLength(MAX_PLANNED_STOPS);
    expect(Math.max(...resizeStops([MAX_PLANNED_LAP], 2))).toBe(MAX_PLANNED_LAP);
  });
});

describe('moveStop', () => {
  it('changes one lap', () => {
    expect(moveStop([5, 10], 0, 7)).toEqual([7, 10]);
  });
  it('pushes the later stops so the order holds', () => {
    expect(moveStop([5, 10, 12], 0, 11)).toEqual([11, 12, 13]);
  });
  it('does not go below the previous stop or lap 1', () => {
    expect(moveStop([5, 10], 1, 2)).toEqual([5, 6]);
    expect(moveStop([5], 0, -3)).toEqual([1]);
  });
  it('ignores an index outside the plan', () => {
    expect(moveStop([5], 3, 9)).toEqual([5]);
  });
});

describe('stopsSummary', () => {
  it('lists the laps in words', () => {
    expect(stopsSummary([6])).toBe('6');
    expect(stopsSummary([6, 12])).toBe('6 e 12');
    expect(stopsSummary([6, 12, 18])).toBe('6, 12 e 18');
  });
});
