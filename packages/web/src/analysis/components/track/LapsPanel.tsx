/** "Voltas e sessões": best laps per car, sessions by day and the consistency of one session. */

import type { Lap, MapCorner, Session } from '@gt7/shared';
import { useMemo, useState } from 'react';
import { formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { navigate, routes } from '../../../lib/route.ts';
import {
  carMatchesFilter,
  isCarFiltering,
  lapsPerCar,
  NO_CAR_FILTER,
} from '../../lib/carFilter.ts';
import {
  dayHeading,
  formatClock,
  formatDuration,
  groupSessionsByDay,
  plural,
} from '../../lib/history.ts';
import { useCarFilter } from '../../lib/useCarFilter.ts';
import type { FetchState } from '../../useFetch.ts';
import { CarName } from '../CarName.tsx';
import { CarFilterChips, CarFilterField } from '../CarPicker.tsx';
import { Card, Empty, ErrorBox, Loading, Tag } from '../ui.tsx';
import { ConsistencyCard } from './ConsistencyCard.tsx';
import { LapList } from './LapList.tsx';
import { useTrackLaps } from './useTrackLaps.ts';

const TOP_PER_CAR = 5;
const SESSIONS_SHOWN = 10;

function pickSession(sessions: Session[], wanted: string | undefined): string {
  if (wanted && sessions.some((s) => s.id === wanted)) return wanted;
  return sessions.find((s) => s.mode === 'live' && s.lapCount >= 2)?.id ?? sessions[0]?.id ?? '';
}

function SessionList({ sessions }: { sessions: Session[] }) {
  const [all, setAll] = useState(false);
  const groups = useMemo(() => {
    const newest = [...sessions].sort((a, b) => b.startedAt - a.startedAt);
    return groupSessionsByDay(all ? newest : newest.slice(0, SESSIONS_SHOWN));
  }, [sessions, all]);
  return (
    <>
      {groups.map((g) => (
        <section key={g.day} className="a-daygroup">
          <h3 className="a-dayhead">{dayHeading(g.day)}</h3>
          <ul className="a-sessionlist">
            {g.items.map((s) => {
              const dur = formatDuration(s.startedAt, s.endedAt);
              return (
                <li key={s.id}>
                  <a className="a-sessionrow" href={routes.session(s.id)}>
                    <span className="a-sessionrow-time num">{formatClock(s.startedAt)}</span>
                    <span className="a-sessionrow-main">
                      <strong>
                        <CarName carCode={s.carCode} logoSize={20} />
                      </strong>
                      <span className="dim a-small">
                        {plural(s.lapCount, uiText('volta'), uiText('voltas'))}
                        {dur ? ` · ${dur}` : ''}
                        {s.endedAt === null && <Tag tone="info">{uiText('em andamento')}</Tag>}
                        {s.mode === 'replayCapture' && (
                          <Tag tone="ref">{uiText('captura de replay')}</Tag>
                        )}
                      </span>
                    </span>
                    <span className="a-sessionrow-best num">
                      {s.bestLapMs ? formatLapTime(s.bestLapMs) : '–'}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!all && sessions.length > SESSIONS_SHOWN && (
        <button type="button" className="a-btn a-btn-ghost" onClick={() => setAll(true)}>
          {uiText('Mostrar todas as sessões ({0})', sessions.length)}
        </button>
      )}
      <p className="dim a-small">
        {uiText('Para apagar uma sessão inteira, abra-a e use “Apagar sessão”.')}
      </p>
    </>
  );
}

export function LapsPanel({
  trackId,
  sessions,
  corners,
  hasTopReference,
  wantedSession,
  fromDailies,
  onChanged,
}: {
  trackId: string;
  sessions: FetchState<Session[]>;
  corners: MapCorner[];
  hasTopReference: boolean;
  wantedSession: string | undefined;
  fromDailies: boolean;
  onChanged: () => void;
}) {
  const laps = useTrackLaps(trackId);
  const [carFilter, setCarFilter] = useCarFilter();
  const list = sessions.data ?? [];
  const usage = useMemo(
    () => lapsPerCar((sessions.data ?? []).map((s) => ({ carCode: s.carCode, laps: s.lapCount }))),
    [sessions.data],
  );
  const groups = useMemo(() => {
    const byCar = new Map<number, Lap[]>();
    for (const l of laps.data ?? []) {
      if (l.flags.includes('replay') || !carMatchesFilter(carFilter, l.carCode)) continue;
      const own = byCar.get(l.carCode);
      if (own) own.push(l);
      else byCar.set(l.carCode, [l]);
    }
    const lastAt = (own: Lap[]) => Math.max(...own.map((l) => l.startedAt));
    return [...byCar.entries()]
      .map(([carCode, own]) => ({ carCode, laps: own.sort((a, b) => a.timeMs - b.timeMs) }))
      .sort((a, b) => lastAt(b.laps) - lastAt(a.laps));
  }, [laps.data, carFilter]);
  const shownSessions = list.filter((s) => carMatchesFilter(carFilter, s.carCode));
  const filtering = isCarFiltering(carFilter);
  const reloadLaps = () => {
    laps.reload();
    onChanged();
  };
  const showAll = {
    label: uiText('Mostrar todos os carros'),
    onClick: () => setCarFilter(NO_CAR_FILTER),
  };
  const live = { label: uiText('Abrir a tela ao vivo'), href: routes.live() };

  return (
    <>
      {(usage.length > 1 || filtering) && (
        <div>
          <div className="a-toolbar">
            <CarFilterField usage={usage} value={carFilter} onChange={setCarFilter} />
          </div>
          {filtering && (
            <div className="cf-chips">
              <CarFilterChips value={carFilter} onChange={setCarFilter} />
            </div>
          )}
        </div>
      )}

      {laps.error && !laps.data ? (
        <ErrorBox error={laps.error} onRetry={laps.reload} />
      ) : !laps.data ? (
        <Loading />
      ) : groups.length === 0 ? (
        filtering ? (
          <Empty action={showAll}>
            <p>{uiText('Nenhuma volta válida com esse carro nesta pista.')}</p>
          </Empty>
        ) : (
          <Empty action={live}>
            <p>{uiText('Ainda não há voltas válidas nesta pista.')}</p>
            <p className="dim">
              {uiText('Complete uma volta limpa (sem sair da pista) e ela aparece aqui.')}
            </p>
          </Empty>
        )
      ) : (
        <div className="a-bestgrid">
          {groups.map((g) => (
            <Card
              key={g.carCode}
              title={<CarName carCode={g.carCode} logoSize={24} className="carname-wrap" />}
              actions={
                <span className="a-small dim">
                  {`${uiText('Melhor')} `}
                  <strong className="num a-pbtime">{formatLapTime(g.laps[0]!.timeMs)}</strong>
                </span>
              }
            >
              <LapList
                laps={g.laps.slice(0, TOP_PER_CAR)}
                hasTopReference={hasTopReference}
                onChanged={reloadLaps}
              />
              {g.laps.length > TOP_PER_CAR && (
                <p className="dim a-small">
                  + {g.laps.length - TOP_PER_CAR}
                  {` ${uiText('voltas válidas com este carro.')}`}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      <Card title={uiText('Sessões')} id="trk-sessions">
        {sessions.error && !sessions.data ? (
          <ErrorBox error={sessions.error} onRetry={sessions.reload} compact />
        ) : !sessions.data ? (
          <Loading />
        ) : list.length === 0 ? (
          <Empty action={live}>
            <p>{uiText('Nenhuma sessão nesta pista ainda.')}</p>
          </Empty>
        ) : shownSessions.length === 0 ? (
          <Empty action={showAll}>
            <p>{uiText('Nenhuma sessão com esse carro nesta pista.')}</p>
          </Empty>
        ) : (
          <SessionList sessions={shownSessions} />
        )}
      </Card>

      {list.length > 0 && (
        <ConsistencyCard
          sessions={list}
          sessionId={pickSession(list, wantedSession)}
          corners={corners}
          onSession={(session) =>
            navigate(
              routes.track(trackId, {
                tab: 'laps',
                session,
                from: fromDailies ? 'dailies' : undefined,
              }),
              true,
            )
          }
        />
      )}
    </>
  );
}
