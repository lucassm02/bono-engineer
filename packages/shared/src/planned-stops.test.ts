import { describe, expect, it } from 'vitest';
import { MAX_PLANNED_LAP, MAX_PLANNED_STOPS, normalizePlannedStops } from './pit-plan.ts';

describe('normalizePlannedStops', () => {
  it('sorts the laps and drops repeats', () => {
    expect(normalizePlannedStops([12, 6, 6, 18])).toEqual([6, 12, 18]);
  });
  it('drops what is not a lap', () => {
    expect(normalizePlannedStops([0, -1, 2.5, '7', null, MAX_PLANNED_LAP + 1, 9])).toEqual([9]);
  });
  it('is empty for anything but a list', () => {
    expect(normalizePlannedStops(undefined)).toEqual([]);
    expect(normalizePlannedStops('5')).toEqual([]);
  });
  it('keeps at most the maximum number of stops', () => {
    const many = Array.from({ length: MAX_PLANNED_STOPS + 4 }, (_, i) => i + 1);
    expect(normalizePlannedStops(many)).toHaveLength(MAX_PLANNED_STOPS);
  });
});
