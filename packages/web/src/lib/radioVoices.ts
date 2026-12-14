/**
 * Neural voices of the radio engineer. Pre-generated packs with no device,
 * browser or online synthesis. The generator (scripts/radio-voices/voices.ts) has one synthesis
 * recipe per `pack`; the manifest test checks that every voice here ships every catalog entry.
 */

import type { Language } from '@gt7/shared';

export interface RadioVoice {
  /** Stable ID saved in preferences (`gt7.engineer.voice`). */
  id: `radio:${string}`;
  /** Manifest key / pack file prefix. */
  pack: string;
  language: Language;
  /**
   * Technical name of the source voice. Never shown to the user (see `voiceLabel`); only the
   * generator and the license credits use it.
   */
  name: string;
  /** Position in the picker: one voice per language, so always 'Voz 1' / 'Voice 1'. */
  slot: 1;
  description: string;
}

const VOICE_WORD: Record<Language, string> = { 'pt-BR': 'Voz', en: 'Voice', es: 'Voz' };

/** What the user reads: 'Voz 1' / 'Voice 1' / 'Voz 1', by the language of the voice. */
export function voiceLabel(voice: Pick<RadioVoice, 'language' | 'slot'>): string {
  return `${VOICE_WORD[voice.language]} ${voice.slot}`;
}

/**
 * One voice per language. Portuguese is the recorded engineer, Bono (pack `rafael`: the source
 * recordings are named after the Cartesia voice). English and Spanish are plain Kokoro voices,
 * with no style mix and no pitch or speed change.
 */
export const RADIO_VOICES: readonly RadioVoice[] = [
  {
    id: 'radio:rafael',
    pack: 'rafael',
    language: 'pt-BR',
    name: 'Bono',
    slot: 1,
    description: 'rádio de pista, com bip e chiado',
  },
  {
    id: 'radio:en-michael',
    pack: 'en-michael',
    language: 'en',
    name: 'Michael',
    slot: 1,
    description: 'direct, mid-range',
  },
  {
    id: 'radio:es-alex',
    pack: 'es-alex',
    language: 'es',
    name: 'Álex',
    slot: 1,
    description: 'tono medio y directo',
  },
];

/** Label of a saved voice ID (`null` when the ID is not in the catalog). */
export function voiceLabelOf(id: string): string | null {
  const voice = RADIO_VOICES.find((v) => v.id === id);
  return voice ? voiceLabel(voice) : null;
}

export const DEFAULT_RADIO_VOICE = 'radio:rafael';

export function defaultRadioVoice(language: Language): RadioVoice {
  return RADIO_VOICES.find((voice) => voice.language === language)!;
}

export function radioVoice(id: string): RadioVoice | undefined {
  return RADIO_VOICES.find((voice) => voice.id === id);
}

/**
 * Saved voice preference → voice in the current catalog. Keeps a known ID; anything else
 * (empty, the retired Dora, a device voiceURI, an unknown ID) moves to the default neural voice.
 */
export function migrateRadioVoice(saved: unknown): string {
  return typeof saved === 'string' && radioVoice(saved) ? saved : DEFAULT_RADIO_VOICE;
}

/** The recorded engineer selected automatically with the UI language. */
export function languageRadioVoice(language: Language): RadioVoice {
  return language === 'pt-BR' ? radioVoice('radio:rafael')! : defaultRadioVoice(language);
}
