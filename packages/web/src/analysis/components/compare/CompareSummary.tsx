/**
 * Compact sticky bar of the comparison: back to the track, the page actions and the numbers of the
 * two laps (times, total delta, sector deltas, ideal lap).
 */

import type { LapComparison } from '@gt7/shared';
import { type CSSProperties, type ReactNode, type Ref, useState } from 'react';
import { Icon } from '../../../components/ui/Icon.tsx';
import { formatDelta, formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { timeTone } from '../../lib/chartData.ts';

export interface SummaryLap {
  title: string;
  color: string;
  invalid?: boolean;
}

interface Props {
  ref?: Ref<HTMLElement>;
  back: { href: string; label: string };
  title: ReactNode;
  sub: ReactNode;
  actions: ReactNode;
  you: SummaryLap;
  reference: SummaryLap;
  comparison: LapComparison;
  ideal: { theoreticalBestMs: number; bestLapMs: number; laps: number } | null;
  warnings: string[];
}

const series = (color: string): CSSProperties => ({ ['--series' as string]: color });

export function CompareSummary({
  ref,
  back,
  title,
  sub,
  actions,
  you,
  reference,
  comparison: c,
  ideal,
  warnings,
}: Props) {
  const [showWarnings, setShowWarnings] = useState(false);
  const sectors = c.sectorDeltasMs ?? [];
  return (
    <header className="cmp-bar" ref={ref}>
      <div className="cmp-bar-top">
        <div className="cmp-bar-titles">
          <a className="a-back" href={back.href}>
            <Icon name="back" size={16} />
            {back.label}
          </a>
          <h1>{title}</h1>
          <p className="cmp-bar-sub">{sub}</p>
        </div>
        <div className="cmp-bar-actions">
          {warnings.length > 0 && (
            <button
              type="button"
              className="ui-btn cmp-bar-warnbtn"
              data-variant="ghost"
              data-size="sm"
              aria-expanded={showWarnings}
              onClick={() => setShowWarnings((v) => !v)}
            >
              <Icon name="alert" size={16} />
              {uiText('Avisos ({0})', warnings.length)}
            </button>
          )}
          {actions}
        </div>
      </div>
      {showWarnings && warnings.length > 0 && (
        <ul className="cmp-bar-warnings" role="note">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <dl className="cmp-bar-stats">
        <div className="cmp-bar-stat" data-series style={series(you.color)}>
          <dt>
            {`${uiText('Você ·')} `}
            {you.title}
          </dt>
          <dd className="num">
            {formatLapTime(c.lapATimeMs)}
            {you.invalid && (
              <span className="ui-badge" data-tone="loss">
                {uiText('inválida')}
              </span>
            )}
          </dd>
        </div>
        <div className="cmp-bar-stat" data-series style={series(reference.color)}>
          <dt>
            {`${uiText('Referência ·')} `}
            {reference.title}
          </dt>
          <dd className="num">{formatLapTime(c.lapBTimeMs)}</dd>
        </div>
        <div className="cmp-bar-stat">
          <dt>{uiText('Delta total')}</dt>
          <dd className="num" data-tone={timeTone(c.totalDeltaMs)}>
            {formatDelta(c.totalDeltaMs)}
          </dd>
          <dd className="cmp-bar-note num">
            {`${uiText('retas')} `}
            {formatDelta(c.straightsDeltaMs)}
          </dd>
        </div>
        {sectors.length > 0 && (
          <div className="cmp-bar-stat">
            <dt>{uiText('Delta por setor')}</dt>
            <dd className="cmp-bar-sectors num">
              {sectors.map((d, k) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: sector index
                <span key={k} data-tone={timeTone(d)}>
                  <small>S{k + 1}</small> {formatDelta(d)}
                </span>
              ))}
            </dd>
          </div>
        )}
        {ideal && (
          <div
            className="cmp-bar-stat"
            title={uiText(
              'Soma dos melhores microssetores de {0} voltas válidas da sessão',
              ideal.laps,
            )}
          >
            <dt>{uiText('Volta ideal da sessão')}</dt>
            <dd className="num">{formatLapTime(ideal.theoreticalBestMs)}</dd>
            <dd className="cmp-bar-note num">
              {formatDelta(ideal.theoreticalBestMs - ideal.bestLapMs)}
              {` ${uiText('vs sua melhor')}`}
            </dd>
          </div>
        )}
      </dl>
    </header>
  );
}
