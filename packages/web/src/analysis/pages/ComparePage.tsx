/**
 * #/analysis/compare?lap=&ref=&extra=&corner= — the comparison workbench: a sticky summary, then
 * the corners by time lost, the synced traces and the map with the advice side by side; the corner
 * table, training plan, driving events and radio review sit in tabs below. One selected corner
 * (`corner`, `all` = whole lap) drives everything.
 */

import type {
  ApiComparison,
  ApiLapDrivingEvents,
  ApiMicrosectors,
  ApiTraces,
  ApiTrackAnalysis,
  DrivingEvent,
  EngineerRadioLog,
  Lap,
  MapColorMode,
  MapCorner,
} from '@gt7/shared';
import { lateralDifference, lateralMarkers, lateralSide, seriesRange } from '@gt7/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { humanizeError } from '../../lib/copy.ts';
import { formatFixed, formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { navigate, type Route, routes } from '../../lib/route.ts';
import { THEME } from '../../lib/theme.ts';
import { startDrill, useDrill } from '../../state/drill.ts';
import { flushEngineerJournal } from '../../state/engineerJournal.ts';
import { addNotice } from '../../state/uiStore.ts';
import { api, urls } from '../api.ts';
import { CarName } from '../components/CarName.tsx';
import {
  type BrakeMarker,
  CompareMap,
  type MapLine,
  type OverlayMarker,
} from '../components/CompareMap.tsx';
import { ComparePicker } from '../components/ComparePicker.tsx';
import { CornerLossPanel } from '../components/CornerLossPanel.tsx';
import { CornerTable } from '../components/CornerTable.tsx';
import { CompareSummary } from '../components/compare/CompareSummary.tsx';
import { CornerAdvice } from '../components/compare/CornerAdvice.tsx';
import { CornerList, CornerStepper, WHOLE_LAP } from '../components/compare/CornerList.tsx';
import { LapPickers, lapTitle } from '../components/compare/LapPickers.tsx';
import { useMedia } from '../components/compare/useMedia.ts';
import { DrivingEventsPanel } from '../components/DrivingEventsPanel.tsx';
import { EngineerRadioReview } from '../components/EngineerRadioReview.tsx';
import { FindingsPanel } from '../components/FindingsPanel.tsx';
import { ActionMenu } from '../components/LapActions.tsx';
import { Panel } from '../components/Panel.tsx';
import { type ChartLap, SyncCharts } from '../components/SyncCharts.tsx';
import { ErrorBox, Loading, PageHead, useTitle } from '../components/ui.tsx';
import {
  COMPARE_TRACE_CHANNELS,
  type CornerSort,
  cornerLabel,
  cornerRange,
  EVENT_TRACE_CHANNELS,
  eventRange,
  lapSeries,
  mergeEventTraces,
  sortRows,
} from '../lib/chartData.ts';
import { CursorBus } from '../lib/cursorBus.ts';
import { REFERENCE_KIND_LABELS } from '../lib/labels.ts';
import { type MapRamp, type RampMode, rampGradient } from '../lib/mapRamp.ts';
import { useFetch } from '../useFetch.ts';

/** Volta analisada = ciano, referência = roxo, extras = laranja e azul (SERIES_COLORS). */
export const LAP_COLORS = {
  subject: THEME.chart1,
  reference: THEME.chart2,
  extra: [THEME.chart3, THEME.chart4, THEME.chart5],
} as const;

const MAX_EXTRA = 2;
/** Stable empty list: the chart series (and so the uPlot instances) must not change on re-render. */
const NO_LAPS: Lap[] = [];

/** Per-sample colouring of your line on the map, plus the lateral difference to the reference. */
interface MapOverlay {
  diff: (number | null)[];
  values?: (number | null)[];
  ramp?: MapRamp;
}

/** What the colour of your line on the map can show (spec 17). */
const MAP_MODES: { id: MapColorMode; label: string }[] = [
  {
    id: 'time',
    get label() {
      return uiText('Ganho e perda');
    },
  },
  {
    id: 'lines',
    get label() {
      return uiText('Linhas');
    },
  },
  {
    id: 'speed',
    get label() {
      return uiText('Velocidade');
    },
  },
  {
    id: 'brake',
    get label() {
      return uiText('Freio');
    },
  },
  {
    id: 'throttle',
    get label() {
      return uiText('Acelerador');
    },
  },
  {
    id: 'diff',
    get label() {
      return uiText('Diferença de linha');
    },
  },
];

/** The ends of the colour legend, in the unit of the channel. */
function rampEnd(mode: RampMode, end: 'lo' | 'hi', v: number): string {
  if (mode === 'speed') return `${Math.round(v)} km/h`;
  if (mode === 'diff') return end === 'lo' ? '0 m' : `${formatFixed(v, 1)} m`;
  return `${Math.round(v * 100)}%`;
}

type TabId = 'table' | 'training' | 'events' | 'radio';

export interface CompareData {
  cmp: ApiComparison;
  traces: ApiTraces | null;
  track: ApiTrackAnalysis | null;
  micro: ApiMicrosectors | null;
  theoretical: { theoreticalBestMs: number; bestLapMs: number; laps: number } | null;
  radio?: EngineerRadioLog[];
  /** Driving events of the subject lap (null while loading or unavailable). */
  events?: ApiLapDrivingEvents | null;
}

export function ComparePage({ route }: { route: Route }) {
  const lapId = route.query.lap ?? '';
  const ref = route.query.ref || 'auto';
  const extra = useMemo(
    () => (route.query.extra ?? '').split(',').filter(Boolean).slice(0, MAX_EXTRA),
    [route.query.extra],
  );
  useTitle(uiText('Comparação de voltas'));

  const cmp = useFetch(lapId ? `cmp:${lapId}:${ref}` : null, () => api.compare(lapId, ref));
  const radio = useFetch(lapId ? `radio:${lapId}` : null, async () => {
    await flushEngineerJournal();
    return api.engineerRadio(lapId);
  });
  // Without a lap (the picker) the previous comparison is still in memory: nothing to load for it.
  const refId = lapId ? (cmp.data?.referenceLap.id ?? null) : null;
  const trackId = cmp.data?.lap.trackId ?? null;
  const lapIds = useMemo(
    () => (refId ? [lapId, refId, ...extra.filter((e) => e !== lapId && e !== refId)] : []),
    [lapId, refId, extra],
  );
  const traces = useFetch(refId ? `tr:${lapIds.join(',')}` : null, () =>
    api.traces(lapIds, COMPARE_TRACE_CHANNELS, refId!),
  );
  const track = useFetch(trackId ? `ta:${trackId}` : null, () => api.trackAnalysis(trackId!));
  const micro = useFetch(refId ? `ms:${lapId}:${refId}` : null, () =>
    api.microsectors([lapId], refId!),
  );
  const sessionId = cmp.data?.lap.sessionId ?? null;
  const theo = useFetch(sessionId ? `theo:${sessionId}` : null, async () => {
    const s = await api.session(sessionId!);
    const ids = s.laps
      .filter((l) => l.valid && !l.isReference)
      .sort((a, b) => a.timeMs - b.timeMs)
      .slice(0, 20)
      .map((l) => l.id);
    if (ids.length === 0) return null;
    const m = await api.microsectors(ids);
    return {
      theoreticalBestMs: m.report.theoreticalBestMs,
      bestLapMs: m.report.bestLapMs,
      laps: ids.length,
    };
  });
  const events = useFetch(lapId ? `ev:${lapId}` : null, () => api.lapEvents(lapId));
  const trackLaps = useFetch(trackId ? `tl:${trackId}` : null, () =>
    api.trackLaps(trackId!, { orderBy: 'time', limit: 80 }),
  );

  if (!lapId) {
    return (
      <>
        <PageHead
          title={uiText('Comparação de voltas')}
          back={
            route.query.track
              ? { href: routes.track(route.query.track), label: uiText('Pista') }
              : { href: routes.home(), label: uiText('Suas pistas') }
          }
        />
        <ComparePicker initialTrack={route.query.track} />
      </>
    );
  }
  if (cmp.error && !cmp.data) {
    return (
      <>
        <PageHead
          title={uiText('Comparação de voltas')}
          back={{ href: routes.home(), label: uiText('Suas pistas') }}
        />
        <ErrorBox error={cmp.error} onRetry={cmp.reload} />
        <p className="cmp-error-actions">
          <a className="ui-btn" data-variant="secondary" href={routes.compare({})}>
            {uiText('Escolher outras voltas')}
          </a>
          {ref !== 'auto' && (
            <a
              className="ui-btn"
              data-variant="secondary"
              href={routes.compare({ lap: lapId, ref: 'auto', extra })}
            >
              {uiText('Tentar com a referência automática')}
            </a>
          )}
        </p>
      </>
    );
  }
  if (!cmp.data) return <Loading text={uiText('Comparando as voltas…')} />;

  return (
    <CompareView
      data={{
        cmp: cmp.data,
        traces: traces.data,
        track: track.data,
        micro: micro.data,
        theoretical: theo.data ?? null,
        radio: radio.data ?? undefined,
        events: events.data,
      }}
      tracesError={traces.error ? humanizeError(traces.error).text : null}
      trackLaps={trackLaps.data ?? NO_LAPS}
      refParam={ref}
      extra={extra}
      cornerParam={route.query.corner ?? null}
    />
  );
}

export function CompareView({
  data,
  tracesError,
  trackLaps,
  refParam,
  extra,
  cornerParam,
  demo = false,
}: {
  data: CompareData;
  tracesError: string | null;
  trackLaps: Lap[];
  refParam: string;
  extra: string[];
  /** `corner` of the URL: a corner id, `all`, or null (= the costliest corner). */
  cornerParam: string | null;
  demo?: boolean;
}) {
  const { cmp, traces, track, micro, theoretical, radio, events } = data;
  const c = cmp.comparison;
  const lap = cmp.lap;
  const refLap = cmp.referenceLap;
  const bus = useMemo(() => new CursorBus(), []);
  const lengthM = c.lengthM ?? track?.polyline.lengthM ?? traces?.toM ?? 0;
  const [selectedEvent, setSelectedEvent] = useState<DrivingEvent | null>(null);
  const [eventTracesOn, setEventTracesOn] = useState(false);
  const traceLapIds = useMemo(() => traces?.laps.map((l) => l.lapId) ?? [], [traces]);
  // Yaw and wheel slip load on the first "Ver traços", on the same grid as the other charts.
  const eventTraces = useFetch(
    eventTracesOn && !demo && traceLapIds.length ? `etr:${traceLapIds.join(',')}` : null,
    () => api.traces(traceLapIds, EVENT_TRACE_CHANNELS, refLap.id),
  );
  const chartTraces = useMemo(
    () => (traces ? mergeEventTraces(traces, eventTraces.data) : null),
    [traces, eventTraces.data],
  );
  const radioMarkers = useMemo(
    () =>
      radio
        ?.filter((log) => log.referenceLapId === refLap.id)
        .flatMap((log) => log.calls.map((call) => call.distanceM)),
    [radio, refLap.id],
  );

  const corners: MapCorner[] = useMemo(() => {
    if (track?.corners.length) return track.corners;
    return c.rows.map((r) => ({ ...r.corner, apexX: Number.NaN, apexZ: Number.NaN }));
  }, [track, c.rows]);

  const costliest = useMemo(
    () =>
      c.rows.reduce<(typeof c.rows)[number] | null>(
        (best, r) => (r.timeLostMs > (best?.timeLostMs ?? 0) ? r : best),
        null,
      ),
    [c.rows],
  );
  const selected =
    cornerParam === WHOLE_LAP || c.rows.some((r) => r.corner.id === cornerParam)
      ? cornerParam!
      : (costliest?.corner.id ?? WHOLE_LAP);
  const focus = selected === WHOLE_LAP ? null : selected;
  const selectedRow = c.rows.find((r) => r.corner.id === focus) ?? null;

  const rangeOf = useCallback(
    (id: string): [number, number] | null => {
      const row = c.rows.find((r) => r.corner.id === id);
      return row ? cornerRange(row.corner, row, lengthM) : null;
    },
    [c.rows, lengthM],
  );
  const [range, setRange] = useState<[number, number] | null>(() => rangeOf(selected));
  // The selection whose range is already applied: a chart zoom or an event range must survive
  // re-renders, and only a selection change coming from the URL recomputes it.
  const applied = useRef(selected);
  useEffect(() => {
    if (applied.current === selected) return;
    applied.current = selected;
    setRange(rangeOf(selected));
    setSelectedEvent(null);
  }, [selected, rangeOf]);

  const writeCorner = useCallback(
    (id: string) => {
      applied.current = id;
      if (demo) return;
      navigate(
        routes.compare({
          lap: lap.id,
          ref: refParam === 'auto' ? undefined : refParam,
          extra,
          corner: id,
        }),
        true,
      );
    },
    [demo, lap.id, refParam, extra],
  );
  const selectCorner = useCallback(
    (id: string) => {
      setSelectedEvent(null);
      setRange(rangeOf(id));
      writeCorner(id);
    },
    [rangeOf, writeCorner],
  );

  const workbenchRef = useRef<HTMLDivElement>(null);
  const showWorkbench = useCallback(() => {
    workbenchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  /** From the tabs below: select the corner and bring the workbench back into view. */
  const openCorner = useCallback(
    (id: string) => {
      selectCorner(id);
      showWorkbench();
    },
    [selectCorner, showWorkbench],
  );

  const onRange = useCallback(
    (r: [number, number] | null) => {
      if (r) setRange(r);
      else selectCorner(WHOLE_LAP);
    },
    [selectCorner],
  );

  const openEvent = useCallback(
    (e: DrivingEvent) => {
      writeCorner(e.cornerId ?? WHOLE_LAP);
      setSelectedEvent(e);
      setEventTracesOn(true);
      setRange(eventRange(e, lengthM));
      showWorkbench();
    },
    [lengthM, writeCorner, showWorkbench],
  );

  const extraLaps = useMemo(
    () =>
      extra
        .map((id) => trackLaps.find((l) => l.id === id))
        .filter((l): l is Lap => !!l && l.id !== lap.id && l.id !== refLap.id),
    [extra, trackLaps, lap.id, refLap.id],
  );

  const chartLaps: ChartLap[] = useMemo(
    () => [
      {
        id: lap.id,
        label: uiText('Você · {0} · {1}', lapTitle(lap), formatLapTime(lap.timeMs)),
        color: LAP_COLORS.subject,
      },
      {
        id: refLap.id,
        label: uiText('Ref · {0} · {1}', lapTitle(refLap), formatLapTime(refLap.timeMs)),
        color: LAP_COLORS.reference,
      },
      ...extra
        .filter((id) => id !== lap.id && id !== refLap.id)
        .map((id, k) => {
          const l = trackLaps.find((x) => x.id === id);
          return {
            id,
            label: l ? `${lapTitle(l)} · ${formatLapTime(l.timeMs)}` : uiText('Volta {0}', id),
            color: LAP_COLORS.extra[k] ?? THEME.text3,
            dash: [5, 4],
          };
        }),
    ],
    [lap, refLap, extra, trackLaps],
  );

  const [mapMode, setMapMode] = useState<MapColorMode>('time');
  // What the colour of your line shows (spec 17): the channel values, scaled to a ramp.
  const overlay = useMemo((): MapOverlay | null => {
    if (!traces) return null;
    const diff = lateralDifference(
      lapSeries(traces, lap.id, 'offset'),
      lapSeries(traces, refLap.id, 'offset'),
    );
    const series = (key: string, scale = 1) => lapSeries(traces, lap.id, key, scale);
    if (mapMode === 'speed') {
      const values = series('speed');
      const r = seriesRange(values);
      return r ? { values, ramp: { mode: 'speed', lo: r[0], hi: r[1] }, diff } : { diff };
    }
    if (mapMode === 'brake') {
      return { values: series('brake'), ramp: { mode: 'brake', lo: 0, hi: 1 }, diff };
    }
    if (mapMode === 'throttle') {
      return { values: series('throttle'), ramp: { mode: 'throttle', lo: 0, hi: 1 }, diff };
    }
    if (mapMode === 'diff') {
      const r = seriesRange(
        diff.map((v) => (v === null ? null : Math.abs(v))),
        0,
        98,
      );
      return { values: diff, ramp: { mode: 'diff', lo: 0, hi: Math.max(1, r?.[1] ?? 1) }, diff };
    }
    return { diff };
  }, [traces, mapMode, lap.id, refLap.id]);

  const mapLines: MapLine[] = useMemo(() => {
    if (!traces) return [];
    const subjectColors =
      mapMode === 'time' ? (micro?.colors.find((x) => x.lapId === lap.id)?.colors ?? null) : null;
    return chartLaps.slice(0, 2).map((l, i) => ({
      id: l.id,
      color: l.color,
      x: lapSeries(traces, l.id, 'x'),
      z: lapSeries(traces, l.id, 'z'),
      colors: i === 0 ? subjectColors : null,
      ...(i === 0 && overlay?.ramp ? { values: overlay.values, ramp: overlay.ramp } : {}),
      width: i === 0 ? 3.4 : 2,
    }));
  }, [traces, micro, chartLaps, lap.id, mapMode, overlay]);

  // The larger differences get a text label, so the map does not rely on colour alone.
  const diffMarkers = useMemo(
    () =>
      overlay && traces && mapMode === 'diff' ? lateralMarkers(traces.distanceM, overlay.diff) : [],
    [overlay, traces, mapMode],
  );
  const overlayMarkers: OverlayMarker[] = useMemo(
    () =>
      diffMarkers.map((m) => {
        const s = lateralSide(m.diffM);
        return {
          distanceM: m.distanceM,
          label: uiText(
            s.side === 'left' ? '{0} m à esquerda' : '{0} m à direita',
            formatFixed(s.meters, 1),
          ),
        };
      }),
    [diffMarkers],
  );

  const brakeMarkers: BrakeMarker[] = useMemo(() => {
    const out: BrakeMarker[] = [];
    for (const r of c.rows) {
      if (r.a.brakePointM !== null) {
        out.push({
          lineId: lap.id,
          distanceM: r.a.brakePointM,
          color: LAP_COLORS.subject,
          label: `F ${r.corner.id}`,
        });
      }
      if (r.b.brakePointM !== null) {
        out.push({
          lineId: refLap.id,
          distanceM: r.b.brakePointM,
          color: LAP_COLORS.reference,
          label: uiText('F ref'),
        });
      }
    }
    return out;
  }, [c.rows, lap.id, refLap.id]);

  const corner = cornerParam ?? undefined;
  const setRef = (v: string) =>
    navigate(routes.compare({ lap: lap.id, ref: v, extra, corner }), true);
  const addExtra = (id: string) =>
    navigate(
      routes.compare({
        lap: lap.id,
        ref: refParam,
        extra: [...extra, id].slice(0, MAX_EXTRA),
        corner,
      }),
      true,
    );
  const removeExtra = (id: string) =>
    navigate(
      routes.compare({ lap: lap.id, ref: refParam, extra: extra.filter((x) => x !== id), corner }),
      true,
    );

  const findings = c.keyFindings?.length ? c.keyFindings : (c.findings ?? []);
  const isReplay = !!c.referenceIsReplay;
  const otherLaps = trackLaps.filter((l) => l.id !== lap.id);
  const [drilling, setDrilling] = useState<string | null>(null);
  const drillCorner = useCallback(async (cornerId: string) => {
    setDrilling(cornerId);
    await startDrill(cornerId, null);
    setDrilling(null);
    if (useDrill.getState().drill?.cornerId === cornerId) {
      addNotice(
        'info',
        uiText('Treino de {0} iniciado. Volte à tela ao vivo e passe pela curva.', cornerId),
        7000,
      );
    }
  }, []);
  const warnings = [
    ...c.warnings,
    ...(isReplay && !c.warnings.some((w) => /replay/i.test(w))
      ? [uiText('Referência de replay: entradas suavizadas, precisão de alguns metros.')]
      : []),
  ];

  const [sort, setSort] = useState<CornerSort>('timeLost');
  const listRows = useMemo(() => sortRows(c.rows, sort), [c.rows, sort]);
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState<TabId>('table');
  const tabs: { id: TabId; label: string }[] = [
    { id: 'table', label: uiText('Curva a curva') },
    { id: 'training', label: uiText('O que treinar') },
    ...(events
      ? [{ id: 'events' as const, label: uiText('Eventos ({0})', events.events.length) }]
      : []),
    ...(radio?.length ? [{ id: 'radio' as const, label: uiText('Chamadas do engenheiro') }] : []),
  ];

  // On phones the charts keep their natural height; above that they fill the workbench.
  const wide = useMedia('(min-width: 761px)');
  const pageRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  // The workbench takes what the summary bar leaves of the viewport.
  useEffect(() => {
    const bar = barRef.current;
    const page = pageRef.current;
    if (!bar || !page || typeof ResizeObserver === 'undefined') return;
    const set = () => page.style.setProperty('--cmp-bar-h', `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="cmp-page" ref={pageRef}>
      <CompareSummary
        ref={barRef}
        back={
          lap.trackId
            ? { href: routes.track(lap.trackId), label: uiText('Pista') }
            : { href: routes.session(lap.sessionId), label: uiText('Sessão') }
        }
        title={
          <>
            {`${uiText('Comparação')} `}
            <span className="dim">· {track?.track.name ?? lap.trackId ?? ''}</span>
          </>
        }
        sub={
          <>
            <CarName carCode={lap.carCode} logoSize={18} />
            {lap.carCode !== refLap.carCode && (
              <>
                {' × '}
                <CarName
                  carCode={refLap.carCode}
                  name={refLap.referenceMeta?.carName}
                  logoSize={18}
                />
              </>
            )}{' '}
            {`${uiText('· referência:')} `}
            {REFERENCE_KIND_LABELS[cmp.referenceKind]}
            {demo && (
              <>
                {' '}
                <span className="ui-badge" data-tone="warn">
                  {uiText('demonstração')}
                </span>
              </>
            )}
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
              onClick={() => setPicking(true)}
            >
              {uiText('Trocar voltas')}
            </button>
            {!demo && (
              <>
                <a
                  className="ui-btn"
                  data-size="sm"
                  href={routes.coach({
                    session: lap.sessionId,
                    lap: lap.id,
                    ref: refLap.id,
                    corner: focus ?? undefined,
                  })}
                >
                  {uiText('Debrief com IA')}
                </a>
                <ActionMenu>
                  <a
                    role="menuitem"
                    className="a-menu-item"
                    href={urls.chartPng(lap.id, refLap.id, focus ?? undefined)}
                    target="_blank"
                    rel="noopener"
                  >
                    {uiText('Gerar gráfico (PNG)')}
                  </a>
                  <a
                    role="menuitem"
                    className="a-menu-item"
                    href={routes.replay(lap.id, { ref: refLap.id })}
                  >
                    {uiText('Ver replay da volta')}
                  </a>
                </ActionMenu>
              </>
            )}
          </>
        }
        you={{ title: lapTitle(lap), color: LAP_COLORS.subject, invalid: !lap.valid }}
        reference={{ title: lapTitle(refLap), color: LAP_COLORS.reference }}
        comparison={c}
        ideal={theoretical}
        warnings={warnings}
      />
      <LapPickers
        open={picking}
        onClose={() => setPicking(false)}
        lap={lap}
        refLap={refLap}
        refParam={refParam}
        otherLaps={otherLaps}
        extra={extra}
        extraLaps={extraLaps}
        maxExtra={MAX_EXTRA}
        colors={LAP_COLORS}
        demo={demo}
        onRef={setRef}
        onAddExtra={addExtra}
        onRemoveExtra={removeExtra}
      />

      <div className="cw" ref={workbenchRef}>
        <CornerStepper rows={listRows} selected={selected} onSelect={selectCorner} />
        <CornerList
          rows={listRows}
          selected={selected}
          onSelect={selectCorner}
          sort={sort}
          onSort={setSort}
          totalDeltaMs={c.totalDeltaMs}
        />
        <div className="cw-charts">
          {chartTraces ? (
            <SyncCharts
              fit={wide}
              radioMarkers={radioMarkers}
              highlight={selectedEvent ? [selectedEvent.startM, selectedEvent.endM] : null}
              traces={chartTraces}
              laps={chartLaps}
              refId={refLap.id}
              corners={corners}
              range={range}
              onRange={onRange}
              bus={bus}
              focusCorner={focus}
              toolbar={
                range && (
                  <span className="cmp-zoom">
                    {focus && !selectedEvent
                      ? cornerLabel(
                          corners.find((x) => x.id === focus) ?? { id: focus, name: null },
                        )
                      : uiText('Trecho')}
                    : {Math.round(range[0])}–{Math.round(range[1])} m
                    <button
                      type="button"
                      className="ui-btn"
                      data-variant="secondary"
                      data-size="sm"
                      onClick={() => selectCorner(WHOLE_LAP)}
                    >
                      {uiText('Volta inteira')}
                    </button>
                  </span>
                )
              }
            />
          ) : tracesError ? (
            <ErrorBox error={tracesError} compact />
          ) : (
            <Loading text={uiText('Carregando os traces…')} />
          )}
        </div>
        <aside className="cw-side">
          <section className="ui-card cmp-mapbox" aria-label={uiText('Mapa da pista')}>
            <label className="cmp-mode">
              <span>{uiText('Cor do seu traçado')}</span>
              <select
                className="ui-select"
                value={mapMode}
                onChange={(e) => setMapMode(e.target.value as MapColorMode)}
              >
                {MAP_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <CompareMap
              outline={track ? { x: track.polyline.x, z: track.polyline.z } : null}
              distanceM={traces?.distanceM ?? []}
              lines={mapLines}
              corners={corners}
              brakeMarkers={brakeMarkers}
              overlayMarkers={overlayMarkers}
              range={range}
              focusCorner={focus}
              bus={bus}
              onCorner={selectCorner}
            />
            {overlay?.ramp && (
              <div className="cmp-ramp">
                <span
                  className="cmp-ramp-bar"
                  style={{ background: rampGradient(overlay.ramp.mode) }}
                />
                <span className="cmp-ramp-ends num">
                  <span>{rampEnd(overlay.ramp.mode, 'lo', overlay.ramp.lo)}</span>
                  <span>{rampEnd(overlay.ramp.mode, 'hi', overlay.ramp.hi)}</span>
                </span>
              </div>
            )}
            {diffMarkers.length > 0 && (
              <ul className="cmp-diff-list">
                {diffMarkers.map((m) => {
                  const s = lateralSide(m.diffM);
                  return (
                    <li key={m.distanceM}>
                      <span className="num">{Math.round(m.distanceM)} m</span>{' '}
                      {uiText(
                        s.side === 'left'
                          ? 'Você passa {0} m à esquerda da referência'
                          : 'Você passa {0} m à direita da referência',
                        formatFixed(s.meters, 1),
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="cmp-map-legend">
              <span>
                <i style={{ background: LAP_COLORS.subject }} />
                {` ${uiText('você')}`}
              </span>
              <span>
                <i style={{ background: LAP_COLORS.reference }} />
                {` ${uiText('referência')}`}
              </span>
              {mapMode === 'time' && (
                <>
                  <span>
                    <i style={{ background: THEME.gain }} />
                    {` ${uiText('ganha tempo')}`}
                  </span>
                  <span>
                    <i style={{ background: THEME.loss }} />
                    {` ${uiText('perde tempo')}`}
                  </span>
                </>
              )}
              <span>
                <i className="cmp-map-ring" />
                {` ${uiText('frenagem')}`}
              </span>
            </div>
          </section>
          <CornerAdvice
            comparison={c}
            row={selectedRow}
            onSelect={selectCorner}
            onDrill={demo ? undefined : drillCorner}
            busy={drilling !== null}
          />
        </aside>
      </div>

      <div className="ui-tabs" role="tablist" aria-label={uiText('Detalhes da comparação')}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`cmp-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="cmp-tabpanel"
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        className="cmp-tabpanel"
        id="cmp-tabpanel"
        role="tabpanel"
        aria-labelledby={`cmp-tab-${tab}`}
      >
        {tab === 'table' && (
          <Panel
            title={uiText('Curva a curva')}
            description={uiText('Clique numa curva para dar zoom nos gráficos e no mapa.')}
          >
            {c.rows.length ? (
              <CornerTable rows={c.rows} focusCorner={focus} onCorner={openCorner} />
            ) : (
              <p className="pn-desc">{uiText('Esta pista ainda não tem curvas detectadas.')}</p>
            )}
          </Panel>
        )}
        {tab === 'training' && (
          <>
            <Panel
              title={uiText('Onde você perde tempo')}
              description={uiText(
                'As curvas que mais custam tempo contra a referência, com a causa provável.',
              )}
            >
              <CornerLossPanel
                comparison={c}
                onZoom={openCorner}
                onDrill={demo ? undefined : drillCorner}
                busyCorner={drilling}
              />
            </Panel>
            <Panel
              title={uiText('O que treinar')}
              description={uiText('As curvas que mais custam tempo, com uma ação para cada.')}
              className="cmp-findings"
            >
              <FindingsPanel
                findings={findings}
                corners={corners}
                referenceIsReplay={isReplay}
                onCorner={openCorner}
              />
            </Panel>
          </>
        )}
        {tab === 'events' && events && (
          <Panel
            title={uiText('Eventos de pilotagem')}
            description={uiText(
              'Momentos da volta em que o carro escapou ou o piloto deixou tempo na pista.',
            )}
            className="cmp-events"
          >
            <DrivingEventsPanel
              events={events.events}
              corners={corners}
              selectedId={selectedEvent?.id ?? null}
              onOpen={openEvent}
              warnings={events.warnings}
            />
            {eventTraces.error && <ErrorBox error={eventTraces.error} compact />}
          </Panel>
        )}
        {tab === 'radio' && radio && (
          <EngineerRadioReview
            lapId={lap.id}
            referenceId={refLap.id}
            logs={radio}
            rows={c.rows}
            onCorner={openCorner}
          />
        )}
      </div>
    </div>
  );
}
