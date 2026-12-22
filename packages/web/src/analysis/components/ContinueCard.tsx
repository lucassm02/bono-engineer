/**
 * Início: "Continuar": the most recently driven track with the car of the latest session, its best
 * lap, the gap to the best top reference of that car and the corners where the time is. The
 * comparison loads on its own, after the card is already on screen.
 */

import { cornerLossRanking } from '@gt7/shared';
import { type ReactNode, useMemo } from 'react';
import { formatDelta, formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { routes } from '../../lib/route.ts';
import { api } from '../api.ts';
import { cornerLabel, timeTone } from '../lib/chartData.ts';
import { fullTrackName, type OverviewCar, type TrackOverview } from '../lib/history.ts';
import { useFetch } from '../useFetch.ts';
import { CarName } from './CarName.tsx';
import { TrackThumb } from './TrackThumb.tsx';
import { Tag } from './ui.tsx';

export function ContinueCard({
  track,
  car,
  demo,
  notice,
}: {
  track: TrackOverview;
  car: OverviewCar;
  demo: boolean;
  /** Compact strip on top of the card (the session that just ended). */
  notice?: ReactNode;
}) {
  const refs = useFetch(`continue-refs:${track.id}:${track.referenceCount}`, () =>
    api.references(track.id),
  );
  // Best lap and gap talk about the same car: only references driven with it count.
  const ref = refs.data
    ?.filter((l) => l.valid && l.carCode === car.carCode)
    .sort((a, b) => a.timeMs - b.timeMs)[0];
  const gapMs = ref && car.bestMs !== null ? car.bestMs - ref.timeMs : null;

  return (
    <section className="ui-card a-continue" aria-labelledby="a-continue-title" data-tour="continue">
      {notice}
      <div className="a-continue-grid">
        <div className="a-continue-head">
          <TrackThumb
            line={track.thumb}
            className="a-continue-thumb"
            label={uiText('Traçado de {0}', track.name)}
          />
          <div className="a-continue-info">
            <p className="ui-eyebrow">{uiText('Continuar')}</p>
            <h2 id="a-continue-title">
              {fullTrackName(track)}
              {demo && <Tag tone="warn">Demo</Tag>}
            </h2>
            <p className="a-continue-car">
              <CarName carCode={car.carCode} name={car.carName} logoSize={18} />
            </p>
            <dl className="a-continue-stats">
              <div>
                <dt>{uiText('Sua melhor volta')}</dt>
                <dd className="num">
                  {car.bestMs !== null ? formatLapTime(car.bestMs) : uiText('sem volta válida')}
                </dd>
              </div>
              {ref && gapMs !== null && (
                <div>
                  <dt>{uiText('Para o top ({0})', formatLapTime(ref.timeMs))}</dt>
                  <dd className="num" data-tone={timeTone(gapMs)}>
                    {formatDelta(gapMs)}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
        <div className="a-continue-time">
          <h3>{uiText('Onde está o tempo')}</h3>
          <CornerTime
            lapId={car.bestLapId}
            refId={ref?.id ?? null}
            refsPending={!refs.data && !refs.error}
            refsError={!refs.data && refs.error ? refs.reload : null}
          />
        </div>
        <div className="a-continue-actions">
          <a className="ui-btn" href={routes.live()}>
            {uiText('Ir para o ao vivo')}
          </a>
          <a className="ui-btn" data-variant="secondary" href={routes.track(track.id)}>
            {uiText('Abrir pista')}
          </a>
        </div>
      </div>
    </section>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <p className="a-continue-empty">
      {uiText('Não foi possível comparar as voltas agora.')}{' '}
      <button
        type="button"
        className="ui-btn"
        data-variant="ghost"
        data-size="sm"
        onClick={onRetry}
      >
        {uiText('Tentar de novo')}
      </button>
    </p>
  );
}

/** The three corners that cost the most; each one opens the comparison on that corner. */
function CornerTime({
  lapId,
  refId,
  refsPending,
  refsError,
}: {
  lapId: string | null;
  refId: string | null;
  refsPending: boolean;
  refsError: (() => void) | null;
}) {
  const cmp = useFetch(lapId && refId ? `continue-cmp:${lapId}:${refId}` : null, () =>
    api.compare(lapId!, refId!),
  );
  const report = useMemo(
    () => (cmp.data ? cornerLossRanking(cmp.data.comparison, { topN: 3 }) : null),
    [cmp.data],
  );

  if (refsError) return <Failed onRetry={refsError} />;
  if (!lapId) {
    return (
      <p className="a-continue-empty">
        {uiText('Feche uma volta válida com este carro para ver onde está o tempo.')}
      </p>
    );
  }
  if (!refsPending && !refId) {
    return (
      <div className="a-continue-empty">
        <p>{uiText('Ainda não há volta do top com este carro para comparar.')}</p>
        <a className="ui-btn" data-variant="secondary" data-size="sm" href={routes.capture()}>
          {uiText('Gravar volta de replay')}
        </a>
      </div>
    );
  }
  if (cmp.error && !cmp.data) return <Failed onRetry={cmp.reload} />;
  if (!report) return <p className="a-continue-empty">{uiText('Comparando as voltas…')}</p>;
  if (report.rows.length === 0) {
    return (
      <p className="a-continue-empty">
        {uiText(
          'Nenhuma curva perdeu mais de {0} ms contra a referência. A diferença está no conjunto da volta.',
          report.minLossMs,
        )}
      </p>
    );
  }
  return (
    <ul className="a-continue-corners">
      {report.rows.map((row) => (
        <li key={row.cornerId}>
          <a href={routes.compare({ lap: lapId, ref: refId!, corner: row.cornerId })}>
            <span>{cornerLabel({ id: row.cornerId, name: row.name })}</span>
            <strong className="num" data-tone="loss">
              {formatDelta(row.lossMs)}
            </strong>
          </a>
        </li>
      ))}
    </ul>
  );
}
