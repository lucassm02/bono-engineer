/** Turns the audio ghost on and off, and lets the driver learn its three sounds. */

import type { GhostCueKind } from '@gt7/shared';
import { beep, setGhost, useGhost } from '../../lib/ghost.ts';
import { t as uiText } from '../../lib/i18n.ts';

const SOUNDS: [GhostCueKind, () => string][] = [
  ['brake', () => uiText('Frear')],
  ['release', () => uiText('Soltar o freio')],
  ['throttle', () => uiText('Acelerar')],
];

export function GhostCard() {
  const on = useGhost();
  return (
    <section className="ui-card focus" aria-label={uiText('Fantasma sonoro')}>
      <h2 className="ui-card-title">{uiText('Fantasma sonoro')}</h2>
      <p className="ui-help">
        {uiText('Bipes nos pontos da sua volta de referência, enquanto você dirige.')}
      </p>
      <button
        type="button"
        className="ui-btn"
        data-variant={on ? 'secondary' : 'primary'}
        aria-pressed={on}
        onClick={() => setGhost(!on)}
      >
        {on ? uiText('Desligar o fantasma') : uiText('Ligar o fantasma')}
      </button>
      {on && (
        <div className="focus-row">
          {SOUNDS.map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
              onClick={() => beep(kind)}
            >
              {uiText('Ouvir: {0}', label())}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
