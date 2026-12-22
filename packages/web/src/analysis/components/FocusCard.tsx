/**
 * "Aula sugerida" (spec 25): the corner that costs the most in a typical lap, the cause, and the
 * lesson that works on it.
 */

import { ACADEMY } from '@gt7/shared';
import { formatDelta, formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { routes } from '../../lib/route.ts';
import { api } from '../api.ts';
import { cornerLabel } from '../lib/chartData.ts';
import { useFetch } from '../useFetch.ts';

export function FocusCard({ session }: { session?: string }) {
  const focus = useFetch(`focus:${session ?? ''}`, () => api.focus(session)).data?.focus;
  const tip = focus?.suggestion;
  // nothing to compare, or no corner above the noise: no card
  if (!focus || !tip) return null;
  const module = ACADEMY.find((m) => m.n === tip.module);
  if (!module) return null;
  const corner = cornerLabel({ id: tip.cornerId, name: tip.cornerName });

  return (
    <section className="ui-card focus" aria-label={uiText('Aula sugerida')}>
      <h2 className="ui-card-title">{uiText('Aula sugerida')}</h2>
      <p>
        <strong>{uiText('Módulo {0} · {1}', module.n, uiText(module.title))}</strong>
        {' · '}
        {corner}
        {focus.trackName ? ` · ${focus.trackName}` : ''}
      </p>
      {tip.cause && (
        <p>
          <span className="dim">{uiText('Provável:')}</span> {tip.cause}
        </p>
      )}
      <ul className="focus-list num">
        {focus.report.rows.map((row) => (
          <li key={row.cornerId}>
            <span>{cornerLabel({ id: row.cornerId, name: row.name })}</span>
            <span data-tone="loss">{formatDelta(row.lossMs)}</span>
          </li>
        ))}
      </ul>
      <p className="dim a-small">
        {focus.againstReference
          ? uiText(
              'Uma volta típica sua ({0}) contra a referência ({1}).',
              formatLapTime(focus.lapTimeMs),
              formatLapTime(focus.referenceTimeMs),
            )
          : uiText(
              'Uma volta típica sua ({0}) contra a sua melhor ({1}).',
              formatLapTime(focus.lapTimeMs),
              formatLapTime(focus.referenceTimeMs),
            )}
      </p>
      <a className="ui-btn" href={routes.lessons({ m: String(module.n), c: tip.cornerId })}>
        {uiText('Abrir a aula')}
      </a>
    </section>
  );
}
