/** Your own valid laps of a track (references and replays left out), fastest first. */

import { api } from '../../api.ts';
import { useFetch } from '../../useFetch.ts';

export function useTrackLaps(trackId: string) {
  const laps = useFetch(`bl:${trackId}`, () =>
    api.trackLaps(trackId, {
      validOnly: true,
      references: 'exclude',
      orderBy: 'time',
      limit: 1000,
    }),
  );
  return { ...laps, own: laps.data?.filter((l) => !l.flags.includes('replay')) ?? null };
}
