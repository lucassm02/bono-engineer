/**
 * What happened in the selected corner: probable cause, the action to try, the key numbers (braking
 * point, minimum speed, throttle) and the drill button. With the whole lap selected it lists the
 * costliest corners instead.
 */

import {
  type CornerComparisonRow,
  cornerLossRanking,
  type FindingConfidence,
  type LapComparison,
} from '@gt7/shared';
import { useMemo } from 'react';
import { formatDelta } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import {
  CORNER_METRICS,
  cornerLabel,
  fixed,
  metricDiff,
  metricTone,
  signed,
  timeTone,
} from '../../lib/chartData.ts';
import { CONFIDENCE_LABELS } from '../../lib/labels.ts';

const KEY_METRICS = CORNER_METRICS.filter((m) =>
  ['brakePointM', 'minSpeedKmh', 'throttlePickupM'].includes(m.key),
);

function Reasons({
  list,
}: {
  list: {
    kind: string;
    message?: string;
    action?: string | null;
    confidence?: FindingConfidence;
  }[];
}) {
  return (
    <ul className="cw-reasons">
      {list.map((r) => (
        <li key={r.kind}>
          <span className="cw-label">
            {uiText('Causa provável')}
            {r.confidence ? ` · ${CONFIDENCE_LABELS[r.confidence]}` : ''}
          </span>
          <p>{r.message}</p>
          {r.action && (
            <p className="cw-action">
              <span aria-hidden="true">→ </span>
              {r.action}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

interface Props {
  comparison: LapComparison;
  row: CornerComparisonRow | null;
  onSelect: (id: string) => void;
  onDrill?: (cornerId: string) => void;
  busy: boolean;
}

export function CornerAdvice({ comparison, row, onSelect, onDrill, busy }: Props) {
  const report = useMemo(
    () => cornerLossRanking(comparison, { topN: comparison.rows.length, minLossMs: -Infinity }),
    [comparison],
  );

  if (!row) {
    const top = report.rows.filter((r) => r.lossMs > 0).slice(0, 3);
    return (
      <section className="ui-card cw-advice" aria-live="polite">
        <header className="cw-advice-head">
          <h2>{uiText('Volta inteira')}</h2>
          <span className="num" data-tone={timeTone(comparison.totalDeltaMs)}>
            {formatDelta(comparison.totalDeltaMs)}
          </span>
        </header>
        <p className="cw-hint">{uiText('Escolha uma curva para ver a causa e o que fazer.')}</p>
        {top.length > 0 && (
          <ul className="cw-top">
            {top.map((r) => (
              <li key={r.cornerId}>
                <button type="button" className="cw-item" onClick={() => onSelect(r.cornerId)}>
                  <span className="cw-item-name">
                    {cornerLabel({ id: r.cornerId, name: r.name })}
                  </span>
                  <span className="num" data-tone="loss">
                    {formatDelta(r.lossMs)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const confident = report.rows.find((r) => r.cornerId === row.corner.id)?.reasons ?? [];
  // Low-confidence findings are still shown (labelled) when nothing stronger explains the corner.
  const reasons = confident.length
    ? confident
    : (row.findings ?? []).filter((f) => f.message).slice(0, 1);

  return (
    <section className="ui-card cw-advice" aria-live="polite">
      <header className="cw-advice-head">
        <h2>{cornerLabel(row.corner)}</h2>
        <span className="num" data-tone={timeTone(row.timeLostMs)}>
          {formatDelta(row.timeLostMs)}
        </span>
      </header>
      {reasons.length ? (
        <Reasons list={reasons.slice(0, 1)} />
      ) : (
        <p className="cw-hint">{uiText('Sem causa clara para esta curva.')}</p>
      )}
      <table className="cw-numbers">
        <thead>
          <tr>
            <td />
            <th scope="col">{uiText('Você')}</th>
            <th scope="col">{uiText('Ref.')}</th>
            <th scope="col">{uiText('Dif.')}</th>
          </tr>
        </thead>
        <tbody className="num">
          {KEY_METRICS.map((m) => {
            const d = metricDiff(row, m.key);
            return (
              <tr key={m.key}>
                <th scope="row" title={m.hint}>
                  {m.short} <small>{m.unit}</small>
                </th>
                <td>{fixed(row.a[m.key as 'minSpeedKmh'], m.digits)}</td>
                <td>{fixed(row.b[m.key as 'minSpeedKmh'], m.digits)}</td>
                <td data-tone={metricTone(m, d)}>{d === null ? '–' : signed(d, m.digits)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {onDrill && (
        <a
          className="ui-btn"
          data-variant="secondary"
          href={routes.lessons({ m: '6', c: row.corner.id })}
        >
          {uiText('Aula desta curva')}
        </a>
      )}
      {onDrill && (
        <button
          type="button"
          className="ui-btn cw-drill"
          data-variant="secondary"
          disabled={busy}
          onClick={() => onDrill(row.corner.id)}
        >
          {uiText('Treinar esta curva')}
        </button>
      )}
      {reasons.length > 1 && <Reasons list={reasons.slice(1)} />}
    </section>
  );
}
