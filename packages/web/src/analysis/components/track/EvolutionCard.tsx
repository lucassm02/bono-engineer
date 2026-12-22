/** Evolution of one car on one track: best lap per day, one corner over time and the trends. */

import type { EvolutionCornerPoint, EvolutionReport, MapCorner } from '@gt7/shared';
import { useMemo, useState } from 'react';
import { formatDelta, formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { SERIES_COLORS } from '../../../lib/theme.ts';
import { api } from '../../api.ts';
import { cornerLabel, signed } from '../../lib/chartData.ts';
import { formatDay } from '../../lib/labels.ts';
import { useFetch } from '../../useFetch.ts';
import { CarName } from '../CarName.tsx';
import { MiniChart, type MiniSeries } from '../MiniChart.tsx';
import { Card, ErrorBox, Loading } from '../ui.tsx';

const EVO_METRICS: {
  key: keyof EvolutionCornerPoint;
  label: string;
  unit: string;
  digits: number;
}[] = [
  {
    key: 'timeLostMs',
    get label() {
      return uiText('Tempo perdido vs base');
    },
    unit: 'ms',
    digits: 0,
  },
  {
    key: 'brakePointDiffM',
    get label() {
      return uiText('Frenagem vs base (+ = mais tarde)');
    },
    unit: 'm',
    digits: 0,
  },
  {
    key: 'minSpeedDiffKmh',
    get label() {
      return uiText('V-mín vs base');
    },
    unit: 'km/h',
    digits: 1,
  },
  {
    key: 'exitSpeedDiffKmh',
    get label() {
      return uiText('Saída vs base');
    },
    unit: 'km/h',
    digits: 1,
  },
  {
    key: 'throttlePickupDiffM',
    get label() {
      return uiText('Retomada vs base (− = antes)');
    },
    unit: 'm',
    digits: 0,
  },
];

function EvolutionSection({ evo, corners }: { evo: EvolutionReport; corners: MapCorner[] }) {
  const [cornerId, setCornerId] = useState<string>('');
  const [metric, setMetric] = useState<keyof EvolutionCornerPoint>('timeLostMs');
  const xs = useMemo(() => evo.days.map((_, i) => i), [evo.days]);
  const dayLabel = (v: number) => {
    const d = evo.days[Math.round(v)];
    return d && Math.abs(v - Math.round(v)) < 0.01 ? formatDay(d.date) : '';
  };
  const lapSeries: MiniSeries[] = useMemo(
    () => [
      {
        label: uiText('Melhor volta'),
        color: SERIES_COLORS[0]!,
        values: evo.days.map((d) => d.bestLapMs),
      },
      {
        label: uiText('Média das 3 melhores'),
        color: SERIES_COLORS[3]!,
        values: evo.days.map((d) => d.top3MeanMs),
        dash: [5, 4],
      },
      ...(evo.baseline
        ? [
            {
              label:
                evo.baseline.kind === 'reference'
                  ? uiText('Referência top')
                  : uiText('Melhor pessoal'),
              color: SERIES_COLORS[1]!,
              values: evo.days.map(() => evo.baseline!.timeMs),
              dash: [2, 4],
            },
          ]
        : []),
    ],
    [evo],
  );
  // Default corner: the one with the biggest time lost on the last day.
  const lastDay = evo.days[evo.days.length - 1];
  const defaultCorner =
    lastDay?.corners.reduce<EvolutionCornerPoint | null>(
      (b, c) => ((c.timeLostMs ?? -1e9) > (b?.timeLostMs ?? -1e9) ? c : b),
      null,
    )?.cornerId ??
    corners[0]?.id ??
    '';
  const cid = cornerId || defaultCorner;
  const def = EVO_METRICS.find((m) => m.key === metric)!;
  const cornerSeries: MiniSeries[] = useMemo(
    () => [
      {
        label: `${cid} · ${def.label}`,
        color: SERIES_COLORS[2]!,
        values: evo.days.map((d) => {
          const v = d.corners.find((c) => c.cornerId === cid)?.[metric];
          return typeof v === 'number' ? v : null;
        }),
      },
    ],
    [evo, cid, metric, def.label],
  );

  if (evo.days.length === 0)
    return <p className="dim">{uiText('Ainda não há voltas suas suficientes nesta pista.')}</p>;

  // Reading aid for the key-corner chart: where the latest day stands, how it moved and the best day.
  const cornerVals = (cornerSeries[0]?.values ?? []).filter((v): v is number => v !== null);
  const cornerLast = cornerVals.at(-1) ?? null;
  const cornerPrev = cornerVals.length > 1 ? cornerVals.at(-2)! : null;
  const cornerBest = cornerVals.length > 0 ? Math.min(...cornerVals) : null;
  const lowerIsBetter = metric === 'timeLostMs';
  const cornerMove = cornerLast !== null && cornerPrev !== null ? cornerLast - cornerPrev : null;
  const fmtCorner = (v: number) => `${signed(v, def.digits)} ${def.unit}`;
  const baseIsRef = evo.baseline?.kind === 'reference';

  return (
    <>
      <p className="dim a-small">
        <CarName carCode={evo.carCode} logoSize={18} />
        {` ${uiText('· base:')}`}{' '}
        {evo.baseline
          ? `${evo.baseline.kind === 'reference' ? uiText('referência top') : uiText('melhor pessoal')} ${formatLapTime(evo.baseline.timeMs)}`
          : uiText('sem base')}{' '}
        · {evo.days.length}
        {` ${uiText('dia(s)')}`}
      </p>
      <div className="a-evo-grid">
        <div>
          <h3 className="a-h3">{uiText('Melhor volta por dia')}</h3>
          <MiniChart
            xs={xs}
            series={lapSeries}
            xLabel={dayLabel}
            yLabel={(v) => formatLapTime(v)}
          />
          <details className="trk-details">
            <summary>{uiText('Tabela por dia')}</summary>
            <div className="a-table-wrap a-evo-values">
              <table className="a-table a-table-cards">
                <thead>
                  <tr>
                    <th>{uiText('Dia')}</th>
                    <th className="num-col">{uiText('Melhor volta')}</th>
                    <th className="num-col">{uiText('Média das 3 melhores')}</th>
                    {evo.baseline && (
                      <th
                        className="num-col"
                        title={
                          evo.baseline.kind === 'reference'
                            ? uiText('Contra a referência top')
                            : uiText('Contra o melhor pessoal')
                        }
                      >
                        {uiText('Diferença')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {evo.days.map((d) => (
                    <tr key={d.date}>
                      <td className="trk-cell-head">{formatDay(d.date)}</td>
                      <td className="num-col num" data-label={uiText('Melhor volta')}>
                        {d.bestLapMs === null ? '–' : formatLapTime(d.bestLapMs)}
                      </td>
                      <td className="num-col num" data-label={uiText('Média das 3 melhores')}>
                        {d.top3MeanMs === null ? '–' : formatLapTime(d.top3MeanMs)}
                      </td>
                      {evo.baseline && (
                        <td className="num-col num" data-label={uiText('Diferença')}>
                          {d.gapToBaselineMs === null ? '–' : formatDelta(d.gapToBaselineMs)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
        <div>
          <h3 className="a-h3">{uiText('Curva-chave')}</h3>
          <div className="a-controls a-controls-tight">
            <select
              value={cid}
              onChange={(e) => setCornerId(e.target.value)}
              aria-label={uiText('Curva')}
            >
              {corners.map((c) => (
                <option key={c.id} value={c.id}>
                  {cornerLabel(c)}
                </option>
              ))}
            </select>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as keyof EvolutionCornerPoint)}
              aria-label={uiText('Métrica')}
            >
              {EVO_METRICS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <p className="dim a-small a-evo-note">
            {lowerIsBetter
              ? baseIsRef
                ? uiText(
                    'Tempo perdido nesta curva na melhor volta de cada dia, contra a referência top. Zero é igual à referência; quanto mais baixo, melhor.',
                  )
                : uiText(
                    'Tempo perdido nesta curva na melhor volta de cada dia, contra o seu melhor pessoal. Zero é igual ao seu melhor; quanto mais baixo, melhor.',
                  )
              : uiText(
                  'Diferença nesta curva na melhor volta de cada dia, contra a base. Zero é igual à base.',
                )}
          </p>
          {cornerLast !== null && (
            <div className="a-stats a-evo-stats">
              <div className="a-stat" data-emph="1">
                <span className="a-stat-k">{uiText('Último dia')}</span>
                <span className="a-stat-v num">{fmtCorner(cornerLast)}</span>
              </div>
              {cornerMove !== null && (
                <div className="a-stat">
                  <span className="a-stat-k">{uiText('Contra o dia anterior')}</span>
                  <span
                    className="a-stat-v num"
                    data-tone={
                      !lowerIsBetter || cornerMove === 0
                        ? undefined
                        : cornerMove < 0
                          ? 'gain'
                          : 'loss'
                    }
                  >
                    {fmtCorner(cornerMove)}
                  </span>
                </div>
              )}
              {lowerIsBetter && cornerBest !== null && (
                <div className="a-stat">
                  <span className="a-stat-k">{uiText('Melhor dia')}</span>
                  <span className="a-stat-v num">{fmtCorner(cornerBest)}</span>
                </div>
              )}
            </div>
          )}
          <MiniChart
            xs={xs}
            series={cornerSeries}
            xLabel={dayLabel}
            yLabel={fmtCorner}
            zeroLine={0}
            includeZero
            valueLabels
          />
        </div>
      </div>
      {evo.trends.length > 0 && (
        <>
          <h3 className="a-h3">{uiText('Tendências (primeiro × último dia)')}</h3>
          <ul className="a-trends">
            {evo.trends.slice(0, 8).map((t) => (
              <li key={`${t.cornerId}-${t.metric}`} data-tone={t.improved ? 'gain' : 'loss'}>
                <span aria-hidden="true">{t.improved ? '▲' : '▼'}</span> {t.message}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function EvolutionCard({
  trackId,
  carCode,
  corners,
}: {
  trackId: string;
  carCode: number | null;
  corners: MapCorner[];
}) {
  const evo = useFetch(`evo:${trackId}:${carCode ?? ''}`, () =>
    api.evolution(trackId, carCode ?? undefined),
  );
  return (
    <Card title={uiText('Evolução')} id="trk-evolution">
      {evo.error && !evo.data ? (
        <ErrorBox error={evo.error} onRetry={evo.reload} compact />
      ) : !evo.data ? (
        <Loading />
      ) : (
        <EvolutionSection evo={evo.data} corners={corners} />
      )}
    </Card>
  );
}
