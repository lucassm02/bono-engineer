/**
 * #/analysis/track/:trackId?tab=&session= — one track in four tabs: overview (best, goal, top,
 * evolution, sectors), laps and sessions, corners and engineer tasks, and top references.
 * Old `tab` values still open the matching tab (see components/track/tabs.ts).
 */

import type { MapCorner } from '@gt7/shared';
import { useState } from 'react';
import { t as uiText } from '../../lib/i18n.ts';
import { navigate, type Route, routes } from '../../lib/route.ts';
import { api } from '../api.ts';
import { EditableTrackName, NewTrackPrompt } from '../components/TrackNaming.tsx';
import { CornersPanel } from '../components/track/CornersPanel.tsx';
import { LapsPanel } from '../components/track/LapsPanel.tsx';
import { OverviewPanel } from '../components/track/OverviewPanel.tsx';
import { ReferencesPanel } from '../components/track/ReferencesPanel.tsx';
import { TrackActions } from '../components/track/TrackActions.tsx';
import { resolveTab, TABS, type TabId } from '../components/track/tabs.ts';
import { useArrival } from '../components/track/useArrival.ts';
import { ErrorBox, Loading, PageHead, useTitle } from '../components/ui.tsx';
import { formatKm } from '../lib/history.ts';
import { useFetch } from '../useFetch.ts';

const NO_CORNERS: MapCorner[] = [];

export function TrackPage({ id, route }: { id: string; route: Route }) {
  return <TrackView key={id} id={id} route={route} />;
}

function TrackView({ id, route }: { id: string; route: Route }) {
  const ta = useFetch(`ta:${id}`, () => api.trackAnalysis(id));
  const trackOnly = useFetch(ta.error ? `t:${id}` : null, () => api.track(id));
  const sessions = useFetch(`ts:${id}`, () => api.sessions({ trackId: id }));
  const [picked, setPicked] = useState<number | null>(null);
  const { tab, anchor } = resolveTab(route.query.tab, route.query.session);
  const data = ta.data;
  const track = data?.track ?? trackOnly.data ?? null;
  useTitle(track?.name ?? uiText('Pista'));
  useArrival(anchor, track !== null);

  const fromDailies = route.query.from === 'dailies';
  const back = fromDailies
    ? { href: routes.dailies(), label: uiText('Voltar às corridas diárias') }
    : { href: routes.home(), label: uiText('Suas pistas') };

  if (ta.error && !track) {
    if (trackOnly.error || !trackOnly.loading) {
      return (
        <>
          <PageHead title={uiText('Pista')} back={back} />
          <ErrorBox error={trackOnly.error ?? ta.error} onRetry={ta.reload} />
        </>
      );
    }
  }
  if (!track) return <Loading />;

  const reload = () => {
    ta.reload();
    trackOnly.reload();
  };

  // The car every number of the page is about: the one picked, else the most driven.
  const cars = data?.records.cars ?? [];
  const car = cars.some((c) => c.carCode === picked)
    ? picked
    : ([...cars].sort((a, b) => b.laps - a.laps)[0]?.carCode ?? null);
  const corners = data?.corners ?? NO_CORNERS;
  const needsName = track.source === 'auto' && track.name.startsWith('Pista desconhecida');
  const tabHref = (t: TabId) =>
    routes.track(id, {
      tab: t === 'overview' ? undefined : t,
      session: t === 'laps' ? route.query.session : undefined,
      from: fromDailies ? 'dailies' : undefined,
    });

  return (
    <>
      <div className="trk-head">
        <PageHead
          back={back}
          title={
            <EditableTrackName
              trackId={id}
              name={track.name}
              layout={track.layout ?? null}
              lengthM={track.lengthM}
              onSaved={reload}
            />
          }
          sub={
            <>
              {formatKm(track.lengthM, 3)} · {track.corners.length}
              {` ${uiText('curvas ·')}`} {track.sectorGates.length}
              {` ${uiText('setores')}`}
            </>
          }
          actions={<TrackActions trackId={id} data={data} carCode={car} onCar={setPicked} />}
        />
      </div>

      {needsName && (
        <NewTrackPrompt trackId={id} lengthM={track.lengthM} onSaved={reload} variant="inline" />
      )}

      <nav className="a-tabs trk-tabs" aria-label={uiText('Seções da pista')}>
        {TABS.map((t) => (
          <a
            key={t.id}
            aria-current={tab === t.id ? 'page' : undefined}
            href={tabHref(t.id)}
            onClick={(e) => {
              e.preventDefault();
              navigate(tabHref(t.id), true);
            }}
          >
            {t.label}
          </a>
        ))}
      </nav>

      <div className="trk-body">
        {(tab === 'overview' || tab === 'references') &&
          !data &&
          (ta.error ? <ErrorBox error={ta.error} onRetry={ta.reload} /> : <Loading />)}
        {tab === 'overview' && data && (
          <OverviewPanel
            trackId={id}
            track={track}
            data={data}
            carCode={car}
            corners={corners}
            sessionCount={sessions.data?.filter((s) => s.mode === 'live').length ?? 0}
            lapsHref={tabHref('laps')}
            referencesHref={tabHref('references')}
            onChanged={reload}
          />
        )}
        {tab === 'laps' && (
          <LapsPanel
            trackId={id}
            sessions={sessions}
            corners={corners}
            hasTopReference={!!data?.references.length}
            wantedSession={route.query.session}
            fromDailies={fromDailies}
            onChanged={reload}
          />
        )}
        {tab === 'corners' && (
          <CornersPanel
            trackId={id}
            track={track}
            data={data}
            corners={corners}
            onChanged={reload}
          />
        )}
        {tab === 'references' && data && <ReferencesPanel data={data} />}
      </div>
    </>
  );
}
