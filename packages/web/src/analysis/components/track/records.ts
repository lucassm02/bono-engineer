import type { ApiTrackAnalysis } from '@gt7/shared';

type Reference = ApiTrackAnalysis['references'][number];

/** Same choice the server makes for `ref=bestReference`: the car's fastest, else the fastest. */
export function bestReferenceFor(
  references: readonly Reference[],
  carCode: number | null,
): Reference | null {
  const fastest = [...references].sort((a, b) => a.timeMs - b.timeMs);
  return fastest.find((r) => r.carCode === carCode) ?? fastest[0] ?? null;
}
