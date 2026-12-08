import { t, useLanguage } from '../lib/i18n.ts';
import { defaultRadioVoice, voiceLabel, voiceLabelOf } from '../lib/radioVoices.ts';
import { stopEngineerPreview, testEngineerVoice, useEngineer } from '../state/engineer.ts';
import { Icon } from './ui/Icon.tsx';

export function RadioVoicePreview() {
  const loading = useEngineer((state) => state.voiceLoading);
  const playing = useEngineer((state) => state.previewPlaying);
  return (
    <button
      type="button"
      className="ui-btn"
      data-variant="secondary"
      data-size="sm"
      disabled={typeof AudioContext === 'undefined' || loading}
      onClick={() => (playing ? stopEngineerPreview() : testEngineerVoice())}
    >
      <Icon name={playing ? 'stop' : 'play'} size={18} />
      {loading ? t('Preparando áudio…') : playing ? t('Parar prévia') : t('Testar voz')}
    </button>
  );
}

export function RadioVoiceStatus() {
  const language = useLanguage();
  const voiceUri = useEngineer((state) => state.voiceUri);
  const error = useEngineer((state) => state.voiceError);
  const fallback = useEngineer((state) => state.voiceFallback);
  const message =
    typeof AudioContext === 'undefined' || error
      ? t('Áudio do engenheiro indisponível. As instruções continuam na tela.')
      : fallback
        ? t(
            '{0} indisponível. Tocando com {1}.',
            voiceLabelOf(voiceUri) ?? '',
            voiceLabel(defaultRadioVoice(language)),
          )
        : null;
  return (
    message && (
      <p className="bn-note" data-tone="warn" role="status">
        {message}
      </p>
    )
  );
}
