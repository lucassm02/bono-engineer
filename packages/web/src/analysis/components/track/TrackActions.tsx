/** Header actions of the track page: car, the one primary comparison and "Mais". */

import type { ApiTrackAnalysis } from '@gt7/shared';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { carLabel } from '../../lib/labels.ts';
import { ActionMenu } from '../LapActions.tsx';

export function TrackActions({
  trackId,
  data,
  carCode,
  onCar,
}: {
  trackId: string;
  data: ApiTrackAnalysis | null;
  carCode: number | null;
  onCar: (carCode: number) => void;
}) {
  const cars = data?.records.cars ?? [];
  const car = cars.find((c) => c.carCode === carCode);
  const lapId = car?.personalBestLapId ?? null;
  const withTop = lapId !== null && (data?.references.length ?? 0) > 0;
  const pickHref = routes.compare({ track: trackId });

  return (
    <>
      {cars.length > 1 && (
        <select
          className="trk-car"
          value={carCode ?? ''}
          onChange={(e) => onCar(Number(e.target.value))}
          aria-label={uiText('Carro')}
        >
          {cars.map((c) => (
            <option key={c.carCode} value={c.carCode}>
              {carLabel(c.carCode)}
            </option>
          ))}
        </select>
      )}
      {cars.length > 0 && (
        <a
          className="a-btn"
          href={withTop ? routes.compare({ lap: lapId, ref: 'bestReference' }) : pickHref}
        >
          {withTop ? uiText('Comparar com o top') : uiText('Comparar voltas')}
        </a>
      )}
      <ActionMenu>
        {withTop && (
          <a role="menuitem" href={pickHref}>
            {uiText('Escolher voltas para comparar')}
          </a>
        )}
        <a role="menuitem" href={routes.coach()}>
          {uiText('Debrief com IA')}
        </a>
        <a role="menuitem" href={routes.sessions({ track: trackId })}>
          {uiText('Lista de sessões')}
        </a>
      </ActionMenu>
    </>
  );
}
