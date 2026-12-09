/**
 * Edits of the pit stop plan of the pre-race screen. The plan is a list of laps in increasing
 * order; these keep it valid while the driver changes the count or one lap.
 */

import { MAX_PLANNED_LAP, MAX_PLANNED_STOPS } from '@gt7/shared';

/** Laps between a new stop and the one before it (or the start). */
export const STOP_SPACING = 5;

/** The plan with `count` stops: new ones go `STOP_SPACING` laps after the last; extras are cut. */
export function resizeStops(stops: readonly number[], count: number): number[] {
  const wanted = Math.max(0, Math.min(MAX_PLANNED_STOPS, Math.round(count)));
  const next = stops.slice(0, wanted);
  while (next.length < wanted) {
    const last = next[next.length - 1] ?? 0;
    next.push(Math.min(MAX_PLANNED_LAP, last + STOP_SPACING));
  }
  return next;
}

/** Moves one stop to `lap`; the stops after it shift to stay at least one lap apart. */
export function moveStop(stops: readonly number[], index: number, lap: number): number[] {
  if (index < 0 || index >= stops.length) return [...stops];
  const next = [...stops];
  const floor = (index > 0 ? next[index - 1]! : 0) + 1;
  next[index] = Math.max(
    floor,
    Math.min(MAX_PLANNED_LAP - (next.length - 1 - index), Math.round(lap)),
  );
  for (let i = index + 1; i < next.length; i++) next[i] = Math.max(next[i]!, next[i - 1]! + 1);
  return next;
}

/** "volta 6" / "voltas 6 e 12" / "voltas 6, 12 e 18" for the summary line. */
export function stopsSummary(stops: readonly number[]): string {
  const list =
    stops.length <= 1
      ? String(stops[0] ?? '')
      : `${stops.slice(0, -1).join(', ')} e ${stops[stops.length - 1]}`;
  return list;
}
