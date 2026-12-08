/** Choose the radio language and audition its recording. */

import type { Language } from '@gt7/shared';
import { useEffect } from 'react';
import {
  getLanguage,
  LANGUAGE_NAMES,
  setLanguage,
  t as uiText,
  useLanguage,
} from '../../lib/i18n.ts';
import { detectLanguage } from '../../lib/onboarding.ts';
import { loadString } from '../../lib/storage.ts';
import { RadioVoicePreview } from '../RadioVoice.tsx';
import { useStepControl } from './ctx.ts';

const LANGUAGES = Object.keys(LANGUAGE_NAMES) as Language[];
/** Same key as `lib/i18n.ts`: present once the language was chosen (or detected) on this device. */
const LANGUAGE_KEY = 'bono.language';

export function WelcomeStep() {
  const language = useLanguage();
  useStepControl({ canContinue: true });

  // First time on this device: start in the language of the browser or the system.
  useEffect(() => {
    if (loadString(LANGUAGE_KEY) !== null) return;
    const detected = detectLanguage(
      navigator.languages?.length ? navigator.languages : [navigator.language],
    );
    if (detected && detected !== getLanguage()) setLanguage(detected);
  }, []);

  return (
    <div className="su-step">
      <fieldset className="su-field">
        <legend className="ui-label">{uiText('Idioma')}</legend>
        <div className="ui-segmented">
          {LANGUAGES.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={language === l}
              onClick={() => setLanguage(l)}
            >
              {LANGUAGE_NAMES[l]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="su-field">
        <legend className="ui-label">{uiText('Voz do engenheiro')}</legend>
        <RadioVoicePreview />
      </fieldset>
    </div>
  );
}
