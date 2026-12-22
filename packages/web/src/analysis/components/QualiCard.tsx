/** The qualifying rehearsal on the lessons page (spec 25). */

import { type QualiPhase, qualiBest } from '@gt7/shared';
import { formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { beginQuali, endQuali, useQuali } from '../../lib/quali.ts';

const PHASES: Record<QualiPhase, () => string> = {
  out: () => uiText('Volta de saída: aqueça os pneus.'),
  fly1: () => uiText('Primeira volta rápida.'),
  fly2: () => uiText('Segunda volta rápida, a última.'),
  in: () => uiText('Volta para os boxes.'),
  done: () => uiText('Classificação encerrada.'),
};

export function QualiCard({ onTrack }: { onTrack: boolean }) {
  const sim = useQuali();
  const best = sim ? qualiBest(sim) : null;
  return (
    <section className="ui-card focus" aria-label={uiText('Simulado de classificação')}>
      <h2 className="ui-card-title">{uiText('Simulado de classificação')}</h2>
      <p className="ui-help">
        {uiText('A volta em que você está vira a de saída. Depois, duas rápidas e a volta.')}
      </p>
      {sim && (
        <>
          <p aria-live="polite">
            <strong>{PHASES[sim.phase]()}</strong>
          </p>
          {sim.times.length > 0 && (
            <ul className="focus-list num">
              {sim.times.map((time, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the flying laps are positional
                <li key={i}>
                  <span>{uiText('Volta {0}', i + 1)}</span>
                  <span>{time === null ? uiText('inválida') : formatLapTime(time)}</span>
                </li>
              ))}
            </ul>
          )}
          {sim.phase === 'done' && best !== null && (
            <p className="num">{uiText('Seu tempo: {0}', formatLapTime(best))}</p>
          )}
        </>
      )}
      <div className="focus-row">
        {(!sim || sim.phase === 'done') && (
          <button
            type="button"
            className="ui-btn"
            data-variant="secondary"
            disabled={!onTrack}
            onClick={beginQuali}
          >
            {uiText('Começar o simulado')}
          </button>
        )}
        {sim && (
          <button type="button" className="ui-btn" data-variant="secondary" onClick={endQuali}>
            {uiText('Encerrar')}
          </button>
        )}
      </div>
      {!onTrack && !sim && <p className="ui-help">{uiText('Entre na pista para começar.')}</p>}
    </section>
  );
}
