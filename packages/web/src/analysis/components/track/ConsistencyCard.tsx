/** Consistency of one session, with the ideal lap that session already showed. */

import type {
  ConsistencyReport,
  CornerMetricKey,
  MapCorner,
  MetricStats,
  Session,
} from '@gt7/shared';
import { formatDelta, formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { api } from '../../api.ts';
import { cornerLabel, fixed } from '../../lib/chartData.ts';
import { formatDateTime } from '../../lib/labels.ts';
import { useFetch } from '../../useFetch.ts';
import { Card, ErrorBox, Loading } from '../ui.tsx';

const CONSISTENCY_METRICS: { key: CornerMetricKey; label: string; unit: string; digits: number }[] =
  [
    {
      key: 'brakePointM',
      get label() {
        return uiText('Frenagem');
      },
      unit: 'm',
      digits: 1,
    },
    {
      key: 'minSpeedKmh',
      get label() {
        return uiText('V-mín');
      },
      unit: 'km/h',
      digits: 1,
    },
    {
      key: 'throttlePickupM',
      get label() {
        return uiText('Retomada');
      },
      unit: 'm',
      digits: 1,
    },
    {
      key: 'exitSpeedKmh',
      get label() {
        return uiText('Saída');
      },
      unit: 'km/h',
      digits: 1,
    },
    {
      key: 'timeInCornerS',
      get label() {
        return uiText('Tempo na curva');
      },
      unit: 's',
      digits: 3,
    },
  ];

function StatCell({
  s,
  digits,
  label,
}: {
  s: MetricStats | undefined;
  digits: number;
  label: string;
}) {
  if (!s || s.n < 2) {
    return (
      <td className="num num-col dim" data-label={label}>
        –
      </td>
    );
  }
  return (
    <td
      className="num num-col"
      data-label={label}
      title={uiText(
        'média {0} · mín {1} · máx {2}',
        fixed(s.mean, digits),
        fixed(s.min, digits),
        fixed(s.max, digits),
      )}
    >
      ±{fixed(s.stdDev, digits)}
    </td>
  );
}

function ConsistencySection({
  report,
  corners,
}: {
  report: ConsistencyReport;
  corners: MapCorner[];
}) {
  const name = (id: string) => {
    const c = corners.find((x) => x.id === id);
    return c ? cornerLabel(c) : id;
  };
  const lt = report.lapTime;
  return (
    <>
      <div className="a-stats">
        <div className="a-stat">
          <span className="a-stat-k">{uiText('Voltas analisadas')}</span>
          <span className="a-stat-v num">{report.lapIds.length}</span>
        </div>
        <div className="a-stat">
          <span className="a-stat-k">{uiText('Melhor')}</span>
          <span className="a-stat-v num">{formatLapTime(lt.min)}</span>
        </div>
        <div className="a-stat">
          <span className="a-stat-k">{uiText('Média')}</span>
          <span className="a-stat-v num">{formatLapTime(lt.mean)}</span>
        </div>
        <div className="a-stat">
          <span className="a-stat-k">{uiText('Desvio-padrão')}</span>
          <span className="a-stat-v num">±{fixed(lt.stdDev / 1000, 3)} s</span>
        </div>
      </div>
      {report.highlights.length > 0 && (
        <ol className="a-highlights">
          {report.highlights.slice(0, 6).map((h) => (
            <li key={`${h.cornerId}-${h.metric}`}>
              {h.message ??
                uiText('{0}: {1} varia ±{2}', name(h.cornerId), h.metric, fixed(h.stdDev, 1))}
            </li>
          ))}
        </ol>
      )}
      <div className="a-table-wrap">
        <table className="a-table a-table-cards">
          <thead>
            <tr>
              <th>{uiText('Curva')}</th>
              {CONSISTENCY_METRICS.map((m) => (
                <th key={m.key} className="num-col">
                  {m.label} <span className="dim">{m.unit}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.corners.map((c) => (
              <tr key={c.cornerId}>
                <td className="trk-cell-head">{name(c.cornerId)}</td>
                {CONSISTENCY_METRICS.map((m) => (
                  <StatCell key={m.key} s={c.metrics[m.key]} digits={m.digits} label={m.label} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="a-section-note">
        {uiText('± = desvio-padrão entre as voltas (passe o mouse para média, mínimo e máximo).')}
      </p>
    </>
  );
}

export function ConsistencyCard({
  sessions,
  sessionId,
  corners,
  onSession,
}: {
  sessions: Session[];
  sessionId: string;
  corners: MapCorner[];
  onSession: (id: string) => void;
}) {
  const consistency = useFetch(sessionId ? `cons:${sessionId}` : null, () =>
    api.consistency(sessionId),
  );
  const theo = useFetch(sessionId ? `theo:${sessionId}` : null, async () => {
    const s = await api.session(sessionId);
    const ids = s.laps
      .filter((l) => l.valid && !l.isReference)
      .sort((a, b) => a.timeMs - b.timeMs)
      .slice(0, 20)
      .map((l) => l.id);
    return ids.length ? api.microsectors(ids) : null;
  });
  return (
    <Card
      title={uiText('Consistência de uma sessão')}
      id="trk-consistency"
      actions={
        sessions.length > 0 && (
          <select
            value={sessionId}
            onChange={(e) => onSession(e.target.value)}
            aria-label={uiText('Sessão')}
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {formatDateTime(s.startedAt)} · {s.lapCount}
                {` ${uiText('voltas')}`}
                {s.mode === 'replayCapture' ? uiText(' · replay') : ''}
              </option>
            ))}
          </select>
        )
      }
    >
      {!sessionId ? (
        <p className="dim">{uiText('Nenhuma sessão nesta pista.')}</p>
      ) : consistency.error ? (
        <ErrorBox error={consistency.error} compact />
      ) : !consistency.data ? (
        <Loading />
      ) : (
        <ConsistencySection report={consistency.data} corners={corners} />
      )}
      {theo.data && (
        <div className="a-theo">
          <h3 className="a-h3">{uiText('Volta ideal da sessão')}</h3>
          <div className="a-stats">
            <div className="a-stat">
              <span className="a-stat-k">{uiText('Sua melhor')}</span>
              <span className="a-stat-v num">{formatLapTime(theo.data.report.bestLapMs)}</span>
            </div>
            <div className="a-stat">
              <span className="a-stat-k">{uiText('Melhores setores')}</span>
              <span className="a-stat-v num">
                {formatLapTime(theo.data.report.theoreticalBestSectorsMs)}
              </span>
            </div>
            <div className="a-stat">
              <span className="a-stat-k">
                {`${uiText('Melhores')} `}
                {theo.data.report.count}
                {` ${uiText('microssetores')}`}
              </span>
              <span className="a-stat-v num">
                {formatLapTime(theo.data.report.theoreticalBestMs)}
              </span>
            </div>
            <div className="a-stat" data-emph="ideal">
              <span className="a-stat-k">{uiText('Ganho possível')}</span>
              <span className="a-stat-v num" data-tone="gain">
                {formatDelta(theo.data.report.theoreticalBestMs - theo.data.report.bestLapMs)}
              </span>
            </div>
          </div>
          <p className="dim a-small">
            {`${uiText('Soma dos melhores trechos de')} `}
            {theo.data.report.laps.length}
            {` ${uiText('voltas válidas: o quanto você já mostrou que consegue andar.')}`}
          </p>
        </div>
      )}
    </Card>
  );
}
