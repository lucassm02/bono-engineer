/**
 * #/home — the home of the app: where to continue (last track and car, where the time is), then the
 * history organised by track, most recent activity first, with the week and the dailies aside.
 */

import { useMemo, useState } from 'react';
import { Icon } from '../../components/ui/Icon.tsx';
import { formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { GT7_INTEGRATION } from '../../lib/integrations.ts';
import { routes } from '../../lib/route.ts';
import { loadJson, saveJson } from '../../lib/storage.ts';
import { openSetupAssistant } from '../../state/setup.ts';
import { api } from '../api.ts';
import { CarName } from '../components/CarName.tsx';
import { CarFilterChips, CarFilterField, FilterChip } from '../components/CarPicker.tsx';
import { ContinueCard } from '../components/ContinueCard.tsx';
import { PendingSetupCard } from '../components/config/HealthSummary.tsx';
import { DailiesAsk } from '../components/DailiesAsk.tsx';
import { DailiesStrip } from '../components/DailiesStrip.tsx';
import { ProposalsCard } from '../components/ProposalsCard.tsx';
import { RecentSessionCard } from '../components/RecentSessionCard.tsx';
import { NewTrackPrompt } from '../components/TrackNaming.tsx';
import { TrackThumb } from '../components/TrackThumb.tsx';
import { ErrorBox, Loading, Tag, useTitle } from '../components/ui.tsx';
import { WeekCard } from '../components/WeekCard.tsx';
import {
  type CarFilter,
  carMatchesFilter,
  isCarFiltering,
  lapsPerCar,
  NO_CAR_FILTER,
} from '../lib/carFilter.ts';
import {
  carsOf,
  filterTracks,
  fullTrackName,
  plural,
  type TrackOverview,
  trendLabel,
  whenLabel,
} from '../lib/history.ts';
import { formatAgo } from '../lib/labels.ts';
import { useCarFilter } from '../lib/useCarFilter.ts';
import { useFetch } from '../useFetch.ts';

const DISMISSED_KEY = 'gt7.nameDismissed';
const HIDE_DEMO_KEY = 'gt7.hideDemo';

function loadDismissed(): string[] {
  const v = loadJson<string[]>(DISMISSED_KEY);
  return Array.isArray(v) ? v : [];
}

function TrackRow({
  t,
  demo,
  carFilter,
  tourAnchor,
}: {
  t: TrackOverview;
  demo: boolean;
  carFilter: CarFilter;
  /** First row of the list: anchor of the guided tour. */
  tourAnchor: boolean;
}) {
  const trend = trendLabel(t.trend);
  // With a car/maker filter the row talks about those cars only.
  const carFiltering = isCarFiltering(carFilter);
  const fcars = carFiltering
    ? t.cars.filter((c) => carMatchesFilter(carFilter, c.carCode))
    : t.cars;
  const best = carFiltering
    ? fcars.reduce<{ ms: number; carCode: number } | null>(
        (b, c) =>
          c.bestMs !== null && (!b || c.bestMs < b.ms) ? { ms: c.bestMs, carCode: c.carCode } : b,
        null,
      )
    : t.best && { ms: t.best.timeMs, carCode: t.best.carCode };
  const lapCount = carFiltering ? fcars.reduce((n, c) => n + c.laps, 0) : t.lapCount;
  const sessionCount = carFiltering ? fcars.reduce((n, c) => n + c.sessions, 0) : t.sessionCount;
  const carCode = best?.carCode ?? fcars[0]?.carCode;
  return (
    <a
      className="a-trackrow"
      href={routes.track(t.id)}
      data-tour={tourAnchor ? 'track-card' : undefined}
    >
      <TrackThumb
        line={t.thumb}
        className="a-trackrow-thumb"
        label={uiText('Traçado de {0}', t.name)}
      />
      <span className="a-trackrow-main">
        <span className="a-trackrow-title">
          {fullTrackName(t)}
          {demo && (
            <Tag
              tone="warn"
              title={uiText('Dados gerados pelo simulador, não são suas voltas reais')}
            >
              Demo
            </Tag>
          )}
          {t.needsName && (
            <Tag tone="info" title={uiText('Ainda sem nome: abra a pista para dizer qual é')}>
              {uiText('sem nome')}
            </Tag>
          )}
        </span>
        <span className="a-trackrow-car">
          {carCode !== undefined && <CarName carCode={carCode} logoSize={16} />}
          {fcars.length > 1 && (
            <span title={uiText('Outros carros nesta pista')}>+{fcars.length - 1}</span>
          )}
          {t.referenceCount > 0 && (
            <Tag tone="ref" title={uiText('Voltas do top do ranking guardadas para comparar')}>
              {t.referenceCount}
              {` ${uiText('ref. do top')}`}
            </Tag>
          )}
        </span>
      </span>
      <span className="a-trackrow-best">
        {best ? (
          <>
            <span
              className="a-trackrow-time num"
              title={
                carFiltering
                  ? uiText('Melhor volta com o filtro')
                  : `${uiText('Melhor volta')} · ${whenLabel(t.best?.at)}`
              }
            >
              {formatLapTime(best.ms)}
            </span>
            {!carFiltering && trend && (
              <span
                className="a-trend"
                data-tone={trend.tone}
                title={uiText(
                  'Melhor volta da última sessão contra a sessão anterior com o mesmo carro',
                )}
              >
                <span aria-hidden="true">
                  {trend.tone === 'gain' ? '▲' : trend.tone === 'loss' ? '▼' : '●'}
                </span>
                {trend.text}
              </span>
            )}
          </>
        ) : (
          <span className="a-trackrow-none">
            {carFiltering
              ? uiText('Sem volta válida com esse filtro.')
              : uiText('Ainda sem volta válida.')}
          </span>
        )}
      </span>
      <span className="a-trackrow-meta">
        <span>
          {plural(sessionCount, uiText('sessão'), uiText('sessões'))}
          {' · '}
          {plural(lapCount, uiText('volta'), uiText('voltas'))}
          {carFiltering ? uiText(' com o filtro') : ''}
        </span>
        {t.lastActivityAt && (
          <span title={uiText('Última atividade')}>{formatAgo(t.lastActivityAt)}</span>
        )}
      </span>
    </a>
  );
}

function EmptyHome({ hiddenDemo, onShowDemo }: { hiddenDemo: boolean; onShowDemo: () => void }) {
  return (
    <div className="a-welcome">
      <div className="a-welcome-art" aria-hidden="true">
        <TrackThumb
          line={{
            x: [0, 40, 80, 100, 90, 60, 30, 10],
            z: [0, -10, 0, 30, 60, 70, 50, 30],
          }}
        />
      </div>
      <h2>
        {hiddenDemo
          ? uiText('Só há dados de demonstração')
          : uiText('Suas pistas vão aparecer aqui')}
      </h2>
      {hiddenDemo ? (
        <p>
          {uiText(
            'Você escondeu os dados de demonstração. Quando pilotar de verdade, as pistas aparecem sozinhas.',
          )}
        </p>
      ) : (
        <p>
          {uiText(
            'Entre em uma pista no simulador conectado e dê algumas voltas. Seus tempos aparecem aqui, organizados por pista.',
          )}
        </p>
      )}
      {!hiddenDemo && (
        <p className="dim">
          <a href={routes.config('connection')}>
            {uiText('Configurar a integração de telemetria')}
          </a>
        </p>
      )}
      <div className="a-actions a-actions-center">
        {hiddenDemo ? (
          <button type="button" className="a-btn" onClick={onShowDemo}>
            {uiText('Mostrar a demonstração')}
          </button>
        ) : (
          <a className="a-btn" href="/?mock=1#/">
            {uiText('Ver demonstração')}
          </a>
        )}
        <a className="a-btn a-btn-ghost" href={routes.live()}>
          {uiText('Abrir a tela ao vivo')}
        </a>
        <a className="a-btn a-btn-ghost" href={routes.capture()}>
          {uiText('Gravar volta de replay')}
        </a>
      </div>
      {!hiddenDemo && (
        <p className="dim a-small">
          {`${uiText(
            'A demonstração mostra a tela ao vivo com um piloto simulado. Para ver o histórico preenchido com voltas de exemplo, rode',
          )} `}
          <code>npm run demo</code>
          {` ${uiText('no PC.')}`}
        </p>
      )}
    </div>
  );
}

export function HomePage() {
  const overview = useFetch('overview', () => api.tracksOverview(), 15000);
  const [query, setQuery] = useState('');
  const [carFilter, setCarFilter] = useCarFilter();
  const [hideDemo, setHideDemo] = useState(() => loadJson<boolean>(HIDE_DEMO_KEY) === true);
  const [dismissed, setDismissed] = useState<string[]>(loadDismissed);
  useTitle(uiText('Pistas'));

  const data = overview.data;
  const isDemo = data?.simulator === true;
  const tracks = data?.tracks ?? [];
  // A track with no own laps (only references) is still a track: it keeps its card.
  const shown = useMemo(
    () =>
      filterTracks(
        tracks,
        { query, carCode: carFilter.carCode, makerId: carFilter.makerId, hideDemo },
        isDemo,
      ),
    [tracks, query, carFilter, hideDemo, isDemo],
  );
  const usage = useMemo(() => lapsPerCar(carsOf(tracks)), [tracks]);
  const unnamed = !isDemo
    ? tracks.filter((t) => t.needsName && t.lapCount > 0 && !dismissed.includes(t.id))
    : [];
  const filtering = query.trim() !== '' || isCarFiltering(carFilter);

  const setHide = (v: boolean) => {
    setHideDemo(v);
    saveJson(HIDE_DEMO_KEY, v);
  };
  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    saveJson(DISMISSED_KEY, next);
  };

  const totalLaps = tracks.reduce((n, t) => n + t.lapCount, 0);
  const totalSessions = tracks.reduce((n, t) => n + t.sessionCount, 0);
  // The track driven last, with the car of its latest session.
  const last =
    isDemo && hideDemo
      ? undefined
      : [...tracks]
          .filter((t) => t.lapCount > 0 && t.cars.length > 0)
          .sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))[0];
  const clearFilters = () => {
    setQuery('');
    setCarFilter(NO_CAR_FILTER);
  };

  const prompt = unnamed
    .slice(0, 1)
    .map((t) => (
      <NewTrackPrompt
        key={t.id}
        trackId={t.id}
        lengthM={t.lengthM}
        onSaved={overview.reload}
        onLater={() => dismiss(t.id)}
      />
    ));
  const demoNote = isDemo && !hideDemo && tracks.length > 0 && (
    <p className="a-note">
      <Tag tone="warn">Demo</Tag>
      {' ' +
        uiText(
          'Você está no modo demonstração: estas voltas vêm de um piloto simulado, não do console.',
        )}
    </p>
  );

  return (
    <div className="a-home">
      <h1 className="a-home-h1">{uiText('Pistas')}</h1>

      {last ? (
        <ContinueCard
          key={last.id}
          track={last}
          car={last.cars[0]!}
          demo={isDemo}
          notice={<RecentSessionCard />}
        />
      ) : (
        data && <RecentSessionCard />
      )}

      <div className="a-home-cols">
        <div className="a-home-main">
          {overview.error && !data ? (
            <ErrorBox error={overview.error} onRetry={overview.reload} />
          ) : !data ? (
            <Loading text={uiText('Carregando suas pistas…')} />
          ) : (
            <>
              {prompt}
              {demoNote}

              {tracks.length === 0 || (isDemo && hideDemo) ? (
                <EmptyHome
                  hiddenDemo={isDemo && hideDemo && tracks.length > 0}
                  onShowDemo={() => setHide(false)}
                />
              ) : (
                <section className="ui-card a-tracks" aria-labelledby="a-tracks-title">
                  <header className="a-tracks-head">
                    <h2 id="a-tracks-title">
                      {filtering ? uiText('Resultado') : uiText('Suas pistas')}
                    </h2>
                    <p className="a-tracks-totals">
                      {filtering
                        ? uiText(
                            '{0} de {1}',
                            shown.length,
                            plural(tracks.length, uiText('pista'), uiText('pistas')),
                          )
                        : [
                            plural(tracks.length, uiText('pista'), uiText('pistas')),
                            plural(totalSessions, uiText('sessão'), uiText('sessões')),
                            plural(totalLaps, uiText('volta'), uiText('voltas')),
                          ].join(' · ')}
                    </p>
                    <a
                      className="ui-btn"
                      data-variant="ghost"
                      data-size="sm"
                      href={routes.sessions()}
                    >
                      {uiText('Todas as sessões')}
                    </a>
                  </header>

                  <search className="a-tracks-tools">
                    <span className="a-search-field">
                      <Icon name="search" size={18} />
                      <input
                        className="a-input"
                        type="search"
                        aria-label={uiText('Buscar pista')}
                        value={query}
                        placeholder={uiText('Buscar pista')}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </span>
                    <CarFilterField usage={usage} value={carFilter} onChange={setCarFilter} />
                    {isDemo && (
                      <label className="a-check-inline">
                        <input
                          type="checkbox"
                          checked={hideDemo}
                          onChange={(e) => setHide(e.target.checked)}
                        />
                        {uiText('Esconder demonstração')}
                      </label>
                    )}
                  </search>

                  {filtering && (
                    <div className="cf-chips">
                      {query.trim() !== '' && (
                        <FilterChip
                          label={uiText('Pista: {0}', query.trim())}
                          title={uiText('Busca por pista')}
                          onRemove={() => setQuery('')}
                        />
                      )}
                      <CarFilterChips value={carFilter} onChange={setCarFilter} />
                      <button
                        type="button"
                        className="a-btn a-btn-quiet a-btn-sm cf-chip-clear"
                        onClick={clearFilters}
                      >
                        {uiText('Limpar filtros')}
                      </button>
                    </div>
                  )}

                  {shown.length === 0 ? (
                    <div className="ui-empty a-empty">
                      <Icon name="search" size={28} />
                      <strong>{uiText('Nenhuma pista encontrada')}</strong>
                      <p>
                        {uiText('Nada combina com esse filtro.')}
                        {isCarFiltering(carFilter) &&
                          uiText(' Talvez você ainda não tenha voltas com esse carro.')}
                      </p>
                      <button type="button" className="a-btn a-btn-ghost" onClick={clearFilters}>
                        {uiText('Limpar filtros')}
                      </button>
                    </div>
                  ) : (
                    <ul className="a-tracklist">
                      {shown.map((t, i) => (
                        <li key={t.id}>
                          <TrackRow
                            t={t}
                            demo={isDemo}
                            carFilter={carFilter}
                            tourAnchor={i === 0}
                          />
                        </li>
                      ))}
                    </ul>
                  )}

                  <a className="a-tracks-source" href={routes.config('connection')}>
                    <span className="ui-dot" data-tone={isDemo ? 'warn' : 'accent'} />
                    <span>
                      {isDemo ? uiText('Fonte das voltas') : uiText('Integração disponível')}
                    </span>
                    <strong>{isDemo ? uiText('Demonstração') : GT7_INTEGRATION.name}</strong>
                  </a>
                </section>
              )}
            </>
          )}
        </div>
        <aside className="a-home-side">
          <PendingSetupCard onOpenAssistant={openSetupAssistant} />
          <DailiesStrip />
          <WeekCard />
          <ProposalsCard />
        </aside>
      </div>
      <DailiesAsk />
    </div>
  );
}
