/**
 * #/analysis/session/:id — one page per session: headline numbers and what to do next, the race
 * result, the table of laps (invalid / out / in laps marked, compare selection, per-lap actions) and
 * the summary (spec 12). `#/analysis/session/:id/summary` opens it on the summary part.
 */

import { type Lap, summaryToText } from '@gt7/shared';
import { useEffect, useMemo, useRef } from 'react';
import { Icon } from '../../components/ui/Icon.tsx';
import { formatDelta, formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { navigate, routes } from '../../lib/route.ts';
import { addNotice } from '../../state/uiStore.ts';
import { api, urls } from '../api.ts';
import { CarName } from '../components/CarName.tsx';
import { FocusCard } from '../components/FocusCard.tsx';
import { ActionMenu } from '../components/LapActions.tsx';
import { RaceResult } from '../components/RaceResult.tsx';
import { KindTag, SessionKindSelect } from '../components/SessionKind.tsx';
import { Delta } from '../components/session/Delta.tsx';
import { LapTable } from '../components/session/LapTable.tsx';
import { RaceDebriefCard } from '../components/session/RaceDebriefCard.tsx';
import { NextTime, SummarySections } from '../components/session/SummarySections.tsx';
import {
  ConfirmButton,
  CopyButton,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Tag,
  useTitle,
} from '../components/ui.tsx';
import { dayHeading, dayKey, formatClock, formatDuration, fullTrackName } from '../lib/history.ts';
import { useFetch } from '../useFetch.ts';

export function SessionPage({ id, focusSummary }: { id: string; focusSummary?: boolean }) {
  // Keyed: going from one session to another starts with a clean selection.
  return <SessionView key={id} id={id} focusSummary={focusSummary ?? false} />;
}

function SessionView({ id, focusSummary }: { id: string; focusSummary: boolean }) {
  const detail = useFetch(`session:${id}`, () => api.session(id), 10000);
  const active = detail.data?.active ?? false;
  const summary = useFetch(`sum:${id}`, () => api.sessionSummary(id), active ? 10000 : undefined);
  const trackId = detail.data?.session.trackId ?? null;
  const track = useFetch(trackId ? `track:${trackId}` : null, () => api.track(trackId!));
  const carCode = detail.data?.session.carCode;
  const pb = useFetch(
    trackId && carCode !== undefined ? `pb:${trackId}:${carCode}` : null,
    async () => {
      const list = await api.trackLaps(trackId!, {
        carCode: carCode!,
        validOnly: true,
        references: 'exclude',
        orderBy: 'time',
        limit: 5,
      });
      return list.find((l) => !l.flags.includes('replay')) ?? null;
    },
  );
  const refs = useFetch(trackId ? `refs:${trackId}` : null, () => api.references(trackId!));
  const isRace = detail.data?.session.kind === 'race';
  const race = useFetch(isRace ? `race:${id}` : null, () => api.sessionRace(id));
  useTitle(focusSummary ? uiText('Resumo da sessão') : uiText('Sessão'));

  const laps = detail.data?.laps ?? [];
  const bestLap = useMemo(
    () =>
      laps
        .filter((l) => l.valid)
        .reduce<Lap | null>((b, l) => (!b || l.timeMs < b.timeMs ? l : b), null),
    [laps],
  );

  // /summary: go to the summary once, after everything above it has its final height.
  const summaryRef = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  const ready = !!detail.data && (!!summary.data || !!summary.error) && (!isRace || !race.loading);
  useEffect(() => {
    if (!focusSummary || !ready || scrolled.current) return;
    const frame = requestAnimationFrame(() => {
      scrolled.current = true;
      summaryRef.current?.scrollIntoView({ block: 'start' });
      summaryRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSummary, ready]);

  if (detail.error && !detail.data)
    return <ErrorBox error={detail.error} onRetry={detail.reload} />;
  if (!detail.data) return <Loading />;
  const { session } = detail.data;
  const s = summary.data;

  const trackName = track.data ? fullTrackName(track.data) : null;
  const trackLabel = trackName ?? (trackId ? uiText('Pista') : uiText('Pista não identificada'));
  const validCount = laps.filter((l) => l.valid).length;
  const sectorCount = Math.max(0, ...laps.map((l) => l.sectorTimesMs.length));
  const bestBySector = Array.from({ length: sectorCount }, (_, k) =>
    Math.min(...laps.filter((l) => l.valid).map((l) => l.sectorTimesMs[k] ?? Infinity)),
  );
  const idealMs =
    sectorCount > 1 && bestBySector.every(Number.isFinite)
      ? bestBySector.reduce((a, b) => a + b, 0)
      : null;
  const duration =
    s?.durationMs != null
      ? formatDuration(0, s.durationMs)
      : formatDuration(session.startedAt, session.endedAt);

  return (
    <div className="sess">
      <PageHead
        back={
          trackId
            ? { href: routes.track(trackId, { tab: 'sessions' }), label: trackLabel }
            : { href: routes.home(), label: uiText('Suas pistas') }
        }
        title={trackId ? <a href={routes.track(trackId)}>{trackLabel}</a> : trackLabel}
        sub={
          <>
            {dayHeading(dayKey(session.startedAt))}, {formatClock(session.startedAt)} ·{' '}
            <CarName carCode={session.carCode} logoSize={22} />
            {session.mode === 'replayCapture' && (
              <Tag tone="ref">{uiText('captura de replay')}</Tag>
            )}
            {active && <Tag tone="info">{uiText('em andamento')}</Tag>}
            <KindTag kind={session.kind} />
          </>
        }
        actions={
          <div className="sess-actions">
            {session.mode === 'live' && (
              <SessionKindSelect
                session={session}
                onChanged={(saved) => detail.setData({ ...detail.data!, session: saved })}
              />
            )}
            <a className="a-btn" href={routes.coach({ session: session.id })}>
              <Icon name="coach" size={18} />
              {uiText('Debrief com IA')}
            </a>
            <ActionMenu>
              {trackId && (
                <a role="menuitem" href={routes.track(trackId, { session: session.id })}>
                  {uiText('Consistência e evolução')}
                </a>
              )}
              {session.recordingFile && (
                <a role="menuitem" href={urls.recording(session.id)} download>
                  {uiText('Baixar gravação (.gt7rec)')}
                </a>
              )}
              {s && (
                <CopyButton
                  label={uiText('Copiar resumo')}
                  text={summaryToText(s, {
                    lapTime: (ms) => formatLapTime(ms),
                    delta: (ms) => formatDelta(ms),
                    ...(trackName ? { trackName } : {}),
                    translate: uiText,
                  })}
                />
              )}
              <hr className="a-menu-sep" />
              <ConfirmButton
                className="a-menu-item a-menu-danger"
                label={uiText('Apagar sessão')}
                question={uiText('Apagar a sessão e todas as voltas?')}
                confirmLabel={uiText('Apagar')}
                disabled={active}
                onConfirm={async () => {
                  try {
                    await api.deleteSession(session.id);
                    addNotice('info', uiText('Sessão apagada.'));
                    navigate(trackId ? routes.track(trackId, { tab: 'sessions' }) : routes.home());
                  } catch (e) {
                    addNotice('error', (e as Error).message, 6000);
                  }
                }}
              />
            </ActionMenu>
          </div>
        }
      />

      <div className="a-stats sess-stats">
        <div className="a-stat" data-emph={bestLap ? '1' : undefined}>
          <span className="a-stat-k">{uiText('Melhor volta')}</span>
          <span className="a-stat-v num">{bestLap ? formatLapTime(bestLap.timeMs) : '–'}</span>
          {bestLap && (
            <span className="a-stat-s">
              {`${uiText('volta')} ${bestLap.number}`}
              {s?.best && (
                <>
                  {' · '}
                  {s.best.deltaMs === null ? (
                    uiText('Primeira vez nesta pista')
                  ) : (
                    <>
                      <Delta ms={s.best.deltaMs} /> {uiText('contra o recorde anterior')}
                    </>
                  )}
                </>
              )}
            </span>
          )}
        </div>
        <div className="a-stat">
          <span className="a-stat-k">{uiText('Voltas')}</span>
          <span className="a-stat-v num">{laps.length}</span>
          <span className="a-stat-s">
            {uiText('{0} válidas · {1} inválidas', validCount, laps.length - validCount)}
          </span>
        </div>
        {idealMs !== null && bestLap && (
          <div className="a-stat" data-emph="ideal">
            <span className="a-stat-k">{uiText('Volta ideal')}</span>
            <span className="a-stat-v num">{formatLapTime(idealMs)}</span>
            <span className="a-stat-s" title={uiText('Soma dos melhores setores da sessão')}>
              {formatDelta(idealMs - bestLap.timeMs)}
              {` ${uiText('vs melhor')}`}
            </span>
          </div>
        )}
        <div className="a-stat">
          <span className="a-stat-k">{uiText('Tempo de pista')}</span>
          <span className="a-stat-v num">{duration ?? '–'}</span>
        </div>
      </div>

      {s && <NextTime suggestions={s.suggestions} />}

      {isRace && (
        <RaceResult session={race.data?.session ?? session} events={race.data?.events ?? []} />
      )}
      {isRace && !active && <RaceDebriefCard laps={laps} events={race.data?.events ?? []} />}
      {!active && laps.length > 0 && <FocusCard session={session.id} />}

      {laps.length === 0 ? (
        <Empty action={{ label: uiText('Abrir a tela ao vivo'), href: routes.live() }}>
          {uiText('Esta sessão ainda não tem voltas completas.')}
        </Empty>
      ) : (
        <LapTable
          sessionId={session.id}
          laps={laps}
          stints={detail.data.stints ?? []}
          bestLap={bestLap}
          pbLapId={pb.data?.id ?? null}
          hasTopReference={(refs.data?.length ?? 0) > 0}
          onLapChanged={(lap) =>
            detail.setData({
              ...detail.data!,
              laps: laps.map((x) => (x.id === lap.id ? lap : x)),
            })
          }
          onLapDeleted={() => {
            detail.reload();
            summary.reload();
            pb.reload();
          }}
        />
      )}

      {(laps.length > 0 || focusSummary) && (
        <section
          ref={summaryRef}
          className="ss-stack sess-summary"
          tabIndex={-1}
          aria-labelledby="sess-summary-title"
        >
          <h2 id="sess-summary-title">{uiText('Resumo da sessão')}</h2>
          {!s ? (
            summary.error ? (
              <ErrorBox error={summary.error} onRetry={summary.reload} compact />
            ) : (
              <Loading />
            )
          ) : s.laps.total === 0 || !s.best ? (
            <p className="ui-card ss-note">
              {uiText('Esta sessão não tem voltas válidas para resumir.')}
            </p>
          ) : (
            <SummarySections s={s} />
          )}
        </section>
      )}
    </div>
  );
}
