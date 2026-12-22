import { formatDelta } from '../../../lib/format.ts';

/** A signed time difference, green when faster and red when slower. */
export function Delta({ ms }: { ms: number }) {
  return (
    <span className="num" data-tone={ms < 0 ? 'gain' : ms > 0 ? 'loss' : undefined}>
      {formatDelta(ms)}
    </span>
  );
}
