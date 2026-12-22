/** "Visão geral": where you stand (best, goal, top), evolution, sectors and the best laps. */

import type { ApiTrackAnalysis, MapCorner, Track } from '@gt7/shared';
import { useState } from 'react';
import { formatDelta, formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { carLabel } from '../../lib/labels.ts';
import { GoalCard } from '../GoalCard.tsx';
import { SectorsTab } from '../SectorsTab.tsx';
import { TrackFicha } from '../TrackFicha.tsx';
import { Card, Empty, ErrorBox, Loading } from '../ui.tsx';
import { EvolutionCard } from './EvolutionCard.tsx';
import { LapList } from './LapList.tsx';
import { bestReferenceFor } from './records.ts';
import { useTrackLaps } from './useTrackLaps.ts';

const FEW_LAPS = 3;

function BestLapsCard({
  trackId,
  carCode,
  hasTopReference,
  allHref,
  lapCount,
  sessionCount,
  onChanged,
}: {
  trackId: string;
  carCode: number | null;
  hasTopReference: boolean;
  allHref: string;
  lapCount: number;
  sessionCount: number;
  onChanged: () => void;
}) {
  const laps = useTrackLaps(trackId);
  const best = laps.own?.filter((l) => l.carCode === carCode).slice(0, FEW_LAPS);
  return (
    <Card
      title={uiText('Melhores voltas')}
      actions={
        <a className="a-btn a-btn-ghost a-btn-sm" href={allHref}>
          {uiText('Ver todas as voltas')}
        </a>
      }
    >
      {laps.error && !laps.data ? (
        <ErrorBox error={laps.error} onRetry={laps.reload} compact />
      ) : !best ? (
        <Loading />
      ) : best.length === 0 ? (
        <p className="dim">{uiText('Ainda não há voltas válidas nesta pista.')}</p>
      ) : (
        <LapList
          laps={best}
          hasTopReference={hasTopReference}
          onChanged={() => {
            laps.reload();
            onChanged();
          }}
        />
      )}
      <p className="dim a-small">
        {uiText('Nesta pista: {0} voltas em {1} sessões.', lapCount, sessionCount)}
      </p>
    </Card>
  );
}

export function OverviewPanel({
  trackId,
  track,
  data,
  carCode,
  corners,
  sessionCount,
  lapsHref,
  referencesHref,
  onChanged,
}: {
  trackId: string;
  track: Track;
  data: ApiTrackAnalysis;
  /** The car the page is showing (null: nothing driven yet). */
  carCode: number | null;
  corners: MapCorner[];
  sessionCount: number;
  lapsHref: string;
  referencesHref: string;
  onChanged: () => void;
}) {
  const [goalTick, setGoalTick] = useState(0);
  const cars = data.records.cars;
  const several = cars.length > 1;
  const best = cars.find((c) => c.carCode === carCode)?.personalBestMs ?? null;
  const top = bestReferenceFor(data.references, carCode);
  const gap = best !== null && top ? best - top.timeMs : null;

  return (
    <>
      <div className="trk-standing">
        <div className="a-stats">
          <div className="a-stat" data-emph="1">
            <span className="a-stat-k">{uiText('Sua melhor volta')}</span>
            <span className="a-stat-v num">{formatLapTime(best)}</span>
          </div>
          <div className="a-stat">
            <span className="a-stat-k">{uiText('Melhor do top')}</span>
            <span className="a-stat-v num">{top ? formatLapTime(top.timeMs) : '–'}</span>
            {top ? (
              <span className="a-stat-s">
                {gap !== null && (
                  <strong className="num" data-tone={gap > 0 ? 'loss' : 'gain'}>
                    {uiText('Você: {0}', formatDelta(gap))}
                  </strong>
                )}
                {gap !== null && ' · '}
                {top.driverName ?? uiText('sem nome')}
                {top.carCode !== carCode ? ` · ${carLabel(top.carCode)}` : ''}
              </span>
            ) : (
              <a className="a-stat-s" href={referencesHref}>
                {uiText('Gravar volta de replay')}
              </a>
            )}
          </div>
        </div>
        <GoalCard
          trackId={trackId}
          cars={cars}
          carCode={several ? carCode : null}
          refreshKey={goalTick}
        />
      </div>

      {cars.length === 0 ? (
        <Empty action={{ label: uiText('Abrir a tela ao vivo'), href: routes.live() }}>
          <p>{uiText('Ainda não há voltas válidas nesta pista.')}</p>
          <p className="dim">
            {uiText('Complete uma volta limpa (sem sair da pista) e ela aparece aqui.')}
          </p>
        </Empty>
      ) : (
        <>
          <EvolutionCard trackId={trackId} carCode={carCode} corners={corners} />
          <div id="trk-sectors">
            <SectorsTab
              trackId={trackId}
              cars={cars}
              carCode={several ? carCode : null}
              onGoalSet={() => setGoalTick((n) => n + 1)}
            />
          </div>
          <BestLapsCard
            trackId={trackId}
            carCode={carCode}
            hasTopReference={data.references.length > 0}
            allHref={lapsHref}
            lapCount={data.lapCount}
            sessionCount={sessionCount}
            onChanged={onChanged}
          />
        </>
      )}

      <TrackFicha track={track} />
    </>
  );
}
