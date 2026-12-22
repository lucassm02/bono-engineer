/** The reading of a race after the flag (spec 25): where time went, pace, mistakes and contacts. */

import { type Lap, raceDebrief, type SessionEvent } from '@gt7/shared';
import { formatDelta, formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { Card } from '../ui.tsx';

/** Below this the two halves of the race were the same pace (ms). */
const SAME_PACE_MS = 150;

export function RaceDebriefCard({ laps, events }: { laps: Lap[]; events: SessionEvent[] }) {
  const d = raceDebrief(laps, events);
  if (laps.length < 2) return null;

  return (
    <Card title={uiText('Debriefing da corrida')}>
      {d.lostLaps.length > 0 ? (
        <>
          <p className="ss-note-line">{uiText('Voltas que mais custaram:')}</p>
          <ul className="ss-list">
            {d.lostLaps.map((l) => (
              <li key={l.lap}>
                <span>
                  {uiText('Volta {0}', l.lap)}
                  {l.impacts > 0 && ` · ${uiText('toque')}`}
                  {l.invalid && ` · ${uiText('inválida')}`}
                </span>{' '}
                <span className="num" data-tone="loss">
                  {formatDelta(l.lostMs)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        d.typicalMs !== null && (
          <p className="ss-note-line">{uiText('Nenhuma volta fugiu do seu ritmo.')}</p>
        )
      )}
      {d.typicalMs !== null && d.bestMs !== null && (
        <p className="ss-note-line">
          {uiText(
            'Ritmo {0} · melhor depois da largada {1}',
            formatLapTime(d.typicalMs),
            formatLapTime(d.bestMs),
          )}
        </p>
      )}
      {d.fadeMs !== null && (
        <p className="ss-note-line">
          {Math.abs(d.fadeMs) < SAME_PACE_MS
            ? uiText('O ritmo se manteve até o fim.')
            : d.fadeMs > 0
              ? uiText('A segunda metade foi {0} mais lenta.', formatDelta(d.fadeMs))
              : uiText('A segunda metade foi {0} mais rápida.', formatDelta(d.fadeMs))}
        </p>
      )}
      <p className="dim a-small">
        {uiText('Voltas inválidas: {0} · impactos: {1}', d.invalidLaps, d.impacts)}
        {d.impactLaps.length > 0 && ` (${uiText('voltas {0}', d.impactLaps.join(', '))})`}
      </p>
    </Card>
  );
}
