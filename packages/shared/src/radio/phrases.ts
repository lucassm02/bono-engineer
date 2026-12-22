/**
 * Single source of truth for everything the radio engineer can say.
 *
 * Every entry is pre-generated for every neural voice by `npm run radio:voices`
 * (packages/web/scripts/radio-voices). To add a call: add it here (as a phrase or as segments),
 * rerun the generator and commit the new packs + manifest. A test fails while any voice lacks a
 * catalog entry.
 *
 * - A **phrase** is a complete utterance, played as one clip. The key is the text itself.
 * - A **segment** is a reusable piece (corner, gear, tenths…). Values without a recorded phrase
 *   are assembled deterministically from segments with a fixed gap (see `RadioUtterance`).
 *
 * `say` overrides the text the synthesizer reads (pronunciation), never the key.
 * No runtime dependencies: the generator imports this module from Node, and the radio decision
 * engine (packages/shared/src/radio) picks its utterances from here.
 */

import { PT_BR_LINES } from './pt-br-lines.ts';

export interface RadioEntry {
  /** Key used by callers and in the manifest. */
  text: string;
  /** What the synthesizer reads, when it differs from `text`. */
  say?: string;
}

/** A complete phrase key, or a sequence of segment/phrase keys played back to back. */
export type RadioUtterance = string | readonly string[];

/** Gap between consecutive clips of a sequence, after each clip's own trimmed pad. */
export const RADIO_SEQUENCE_GAP_MS = 60;

// ---- pt-BR numbers ---------------------------------------------------------------------------

const UNITS = [
  'zero',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];
const TENS = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];
const HUNDREDS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

/** Spell an integer 0–999 in pt-BR (masculine): 150 → "cento e cinquenta". */
export function ptNumber(value: number): string {
  const n = Math.trunc(value);
  if (n < 0 || n > 999) throw new RangeError(`ptNumber: ${value}`);
  if (n < 20) return UNITS[n]!;
  if (n === 100) return 'cem';
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]!);
  if (rest >= 20) {
    parts.push(TENS[Math.floor(rest / 10)]!);
    if (rest % 10) parts.push(UNITS[rest % 10]!);
  } else if (rest) parts.push(UNITS[rest]!);
  return parts.join(' e ');
}

// ---- Live driving calls (Treino) -------------------------------------------------------------

export const BRAKE_WORDS = {
  brake: 'Freio',
  brakeHard: 'Freada forte',
  brakeLight: 'Toque no freio',
} as const;

export const ACTION_WORDS = {
  release: 'Solta o freio',
  releaseSmooth: 'Vai soltando o freio',
  coast: 'Deixa rolar',
  throttle: 'Volta no acelerador',
  throttleSmooth: 'Acelera, suave',
} as const;

/** Distances (m) with a recorded braking call. */
export const BRAKE_MARKS = [50, 100, 150, 200, 250, 300] as const;

const BRAKE_PERCENTAGES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
export const brakePercentSegment = (percent: number) => `${ptNumber(percent)} por cento de freio`;
const brakeDistanceSegment = (meters: number) => `em ${ptNumber(meters)} metros.`;

export const detailedBrakeUtterance = (percent: number, meters: number): RadioUtterance => [
  brakePercentSegment(percent),
  brakeDistanceSegment(meters),
];

export const brakePhrase = (kind: keyof typeof BRAKE_WORDS, meters: number) =>
  `${BRAKE_WORDS[kind]} em ${ptNumber(meters)}.`;
export const actionPhrase = (kind: keyof typeof ACTION_WORDS) => `${ACTION_WORDS[kind]}.`;
export const BRAKE_NOW = 'Freia.';

/** Every phrase the live engineer (engineerRadio.ts) can call today. */
export const LIVE_CALL_PHRASES: readonly string[] = [
  ...(Object.keys(BRAKE_WORDS) as (keyof typeof BRAKE_WORDS)[]).flatMap((kind) =>
    BRAKE_MARKS.map((meters) => brakePhrase(kind, meters)),
  ),
  ...(Object.keys(ACTION_WORDS) as (keyof typeof ACTION_WORDS)[]).map(actionPhrase),
  BRAKE_NOW,
];

// ---- Car, strategy and result phrases (spec do engenheiro de rádio) --------------------------

export const TYRES_COLD = 'Pneus frios. Aqueça progressivamente.';
export const TYRES_OK = 'Pneus na faixa.';
export const TYRES_HOT = 'Pneus quentes.';
export const TYRES_WEAR_SOON = 'Limite estimado dos pneus em até duas voltas.';
export const TYRES_WEAR_LIMIT = 'Pneus no limite estimado.';
export const FUEL_SHORT = 'Nesse ritmo, falta combustível para terminar. Economize nesta volta.';
export const PIT_THIS_LAP = 'Box nesta volta.';
export const PIT_NEXT_LAP = 'Box na próxima volta.';
export const TYRES_WEAR_PREPARE =
  'Pneus perto do limite em cerca de quatro voltas. Prepare a parada.';
export const TYRES_WEAR_PIT = 'Pneus no limite em até duas voltas. Sugiro box.';
export const PACE_SLOWER = 'Seu ritmo caiu. Concentração.';
export const PACE_FASTER = 'Seu ritmo melhorou. Boa.';
export const PACE_RECOVERED = 'Boa, o ritmo voltou.';
export const PACE_STABLE = 'Ritmo estável. Mantém.';
export const RACE_HELLO = 'Tô no rádio. Boa corrida.';
export const RACE_FINAL_LAP = 'Última volta.';
export const RACE_FLAG = 'Bandeirada.';
export const RACE_WELL_DONE = 'Boa corrida.';
export const RACE_FINISH_RECOVERY = 'Boa recuperação no fim.';
export const RACE_SECTOR_GAINS = [
  'No primeiro setor, você ganhou',
  'No segundo setor, você ganhou',
  'No último setor, você ganhou',
] as const;
export const RACE_BEST_FINAL_LAP = 'Sua melhor volta foi a última.';
export const RACE_BEST_LAP_NOW = 'Essa foi sua melhor volta da corrida.';
export const RACE_BEST_LAP_PREFIX = 'Sua melhor volta da corrida foi a volta';
export const MAX_RECORDED_LAP_NUMBER = 25;
export const lapNumberSegment = (lap: number) => `@lap-number/${lap}`;
export const RACE_POSITION_RECOVERY = 'Foco. Dá pra recuperar essa posição.';
export const RACE_CORNER_FOCUS = 'a gente tá perdendo tempo ali.';
export const RACE_CORNER_CAUTION = 'mais calma na próxima passagem.';
export const LIFT_THROTTLE = 'Alivia o acelerador.';
export const GOOD_LAP = 'Boa volta.';
export const LEARN_REFERENCE = 'Faz uma volta válida pra eu ter uma referência.';
export const DRILL_BASELINE = 'Essa fica de referência. Vamos comparar na próxima.';
export const SAME_TIME = 'Mesmo tempo.';

/** Fuel autonomy when the race length is unknown, by whole laps left (0 = less than one lap). */
export const FUEL_LAPS = {
  0: 'Combustível para menos de uma volta.',
  1: 'Combustível para uma volta.',
  2: 'Combustível para duas voltas.',
  5: 'Combustível para cinco voltas.',
} as const;
export type FuelLapsLeft = keyof typeof FUEL_LAPS;

export const ALERT_PHRASES: readonly string[] = [
  TYRES_COLD,
  TYRES_OK,
  TYRES_HOT,
  TYRES_WEAR_SOON,
  TYRES_WEAR_LIMIT,
  FUEL_SHORT,
  PIT_THIS_LAP,
  PIT_NEXT_LAP,
  TYRES_WEAR_PREPARE,
  TYRES_WEAR_PIT,
  PACE_SLOWER,
  PACE_FASTER,
  PACE_RECOVERED,
  PACE_STABLE,
  RACE_HELLO,
  RACE_FINAL_LAP,
  RACE_FLAG,
  RACE_WELL_DONE,
  RACE_FINISH_RECOVERY,
  RACE_POSITION_RECOVERY,
  RACE_CORNER_FOCUS,
  RACE_CORNER_CAUTION,
  LIFT_THROTTLE,
  GOOD_LAP,
  LEARN_REFERENCE,
  DRILL_BASELINE,
  SAME_TIME,
  FUEL_LAPS[5],
  FUEL_LAPS[2],
  FUEL_LAPS[1],
  FUEL_LAPS[0],
];

// ---- Braking lessons (spec 22) ---------------------------------------------------------------

/** "Chegou em" + the number; the targets reuse the brake-percentage segments. */
export const LESSON_LINES = {
  open: 'Vamos treinar o freio.',
  onStraight: 'quando puder, na reta.',
  youHit: 'Chegou em',
  hit: 'Na mosca.',
  nearLow: 'Quase. Um pouco mais de pedal.',
  nearHigh: 'Quase. Um pouco menos de pedal.',
  low: 'Faltou pedal, pode apertar mais.',
  high: 'Passou do ponto. Aperta menos.',
  short: 'Soltou rápido demais. Segura um instante.',
  releaseGood: 'Boa soltura. Repete essa.',
  releaseEarly: 'Soltou antes de virar. Leva um resto de freio pra dentro da curva.',
  releaseAbrupt: 'Soltou de uma vez. Vai aliviando aos poucos.',
  releaseReapply: 'Você soltou e apertou de novo. Solta num movimento só.',
  releaseLong: 'Ficou no freio até tarde. Termina de soltar antes do meio da curva.',
  void: 'Essa não valeu. Vamos de novo.',
  levelUp: 'Tá pegando. Vou apertar a margem.',
  levelDown: 'Vamos voltar um passo.',
  lastAttempt: 'Última tentativa.',
  endGood: 'Fim da aula. Mandou bem.',
  endBetter: 'Fim da aula. Já melhorou.',
  endRepeat: 'Fim da aula. Vale repetir essa.',
  mark: 'Essa é a sua marca.',
  spotLate: 'Freou depois da marca.',
  quickSlow: 'Demorou a chegar no pico. Pisa de uma vez.',
  turning: 'Freou com o volante virado. Freie com o carro reto.',
  sawing: 'Corrigiu o volante na entrada. Vira uma vez só.',
  coastNone: 'Emendou o freio no acelerador. Deixa o carro rolar um instante.',
  slowBlock: 'Perdeu tempo no conjunto.',
  slowerLap: 'Volta mais lenta que o ritmo.',
  fasterLap: 'Volta mais rápida que o ritmo.',
  slowerPass: 'Sem ganho no trecho.',
} as const;

/** Largest value the engineer says as a bare number ("Chegou em" + "quarenta e quatro."). */
export const MAX_SPOKEN_NUMBER = 100;
/** A bare number. 1–MAX_RECORDED_LAP_NUMBER reuse the lap-number takes. */
export const numberSegment = (value: number) => `@lap-number/${value}`;

// ---- Segments ---------------------------------------------------------------------------------

export const MAX_CORNER = 20;
export const MAX_TENTHS = 9;
const GEARS = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava'];

/** "Na T4" → spoken "Na curva quatro". Corners 1–MAX_CORNER. */
export const cornerSegment = (corner: number) => `Na T${corner}`;
export const attentionCornerSegment = (corner: number) => `Atenção na T${corner}`;
export const MAX_RADIO_POSITION = 20;
export const positionSegment = (position: number) => `P${position}.`;
/** "Terceira marcha." Gears 1–8. */
export const gearSegment = (gear: number) => {
  const word = GEARS[gear - 1];
  if (!word) throw new RangeError(`gearSegment: ${gear}`);
  return `${word[0]!.toUpperCase()}${word.slice(1)} marcha.`;
};
/** "dois décimos." Tenths 1–MAX_TENTHS. */
export const tenthsSegment = (tenths: number) =>
  tenths === 1 ? 'um décimo.' : `${ptNumber(tenths)} décimos.`;
export const ONE_SECOND = 'um segundo.';
export const OVER_ONE_SECOND = 'mais de um segundo.';
export const IMPROVED = 'Melhorou';
export const LOST = 'Perdeu';

/** Start of a corner range, spoken "da curva um". */
export const fromCornerSegment = (corner: number) => `da T${corner}`;
/** End of a corner range, spoken "até a curva três". */
export const toCornerSegment = (corner: number) => `à T${corner}.`;

// ---- Coaching (Treino: Aprender pista, Ganhar tempo, Consistência, resumo) --------------------

/** "Você melhorou" + "da T1" + "à T3." */
export const YOU_IMPROVED = 'Você melhorou';
/** "Na T4" + "você melhorou." */
export const YOU_IMPROVED_HERE = 'você melhorou.';

/** Post-hoc correction of Ganhar tempo: "Na T4" + cause + action. */
export const CAUSE_WORDS = {
  heldBrake: 'você segurou o freio.',
  brakeEarly: 'você freou cedo.',
  lateThrottle: 'você demorou a acelerar.',
  coasting: 'você ficou sem pedal.',
} as const;
export const CAUSE_ACTIONS = {
  heldBrake: 'Na próxima, comece a soltar quando virar.',
  brakeEarly: 'Na próxima, freie mais tarde.',
  lateThrottle: 'Na próxima, acelere mais cedo.',
  coasting: 'Na próxima, emende freio e acelerador.',
} as const;
/**
 * Causes whose action only restates the cause in reverse ("você demorou a acelerar" →
 * "acelere mais cedo"): the correction stops at the cause, which already says what to do.
 */
export const CAUSES_WITHOUT_ACTION: ReadonlySet<keyof typeof CAUSE_WORDS> = new Set([
  'brakeEarly',
  'lateThrottle',
]);
/** Next action of the summary: "Na T4" + "foque na soltura do freio." */
export const CAUSE_FOCUS = {
  heldBrake: 'foque na soltura do freio.',
  brakeEarly: 'foque no ponto de freada.',
  lateThrottle: 'foque na retomada do acelerador.',
  coasting: 'foque na emenda dos pedais.',
  gear: 'foque na marcha.',
} as const;

/** Driving events (high confidence, after the car straightens): "Na T9" + event + action. */
export const EVENT_WORDS = {
  frontLock: 'você travou a dianteira.',
  oversteer: 'a traseira escapou.',
  understeer: 'o carro saiu de frente.',
  exitTraction: 'a traseira patinou na saída.',
} as const;
export const EVENT_ACTIONS = {
  easeBrakePeak: 'Na próxima, alivie o pico do freio.',
  releaseSmoother: 'Na próxima, solte o freio mais suave.',
  progressiveThrottle: 'Na próxima, acelere de forma progressiva.',
  smootherPedals: 'Na próxima, suavize a troca de pedais.',
  turnLessOnEntry: 'Na próxima, vire menos na entrada.',
  slowerThrottle: 'Na próxima, abra o acelerador mais devagar.',
  lessSteering: 'Na próxima, tire um pouco de volante.',
  doseThrottle: 'Na próxima, dose o acelerador.',
} as const;
export type EventAction = keyof typeof EVENT_ACTIONS;

/** Block summary: "Distância para a meta:" + "três décimos." */
export const TO_GOAL = 'Distância para a meta:';
/** Consistência: "Variação de" + "três décimos." + adherence. */
export const VARIATION = 'Variação de';
export const ADHERENCE = {
  all: 'Todas as voltas na meta.',
  most: 'A maioria das voltas na meta.',
  half: 'Metade das voltas na meta.',
  few: 'Poucas voltas na meta.',
  none: 'Nenhuma volta na meta.',
} as const;
export type Adherence = keyof typeof ADHERENCE;

export const COACHING_PHRASES: readonly string[] = [
  YOU_IMPROVED,
  YOU_IMPROVED_HERE,
  ...Object.values(CAUSE_WORDS),
  ...Object.values(CAUSE_ACTIONS),
  ...Object.values(CAUSE_FOCUS),
  ...Object.values(EVENT_WORDS),
  ...Object.values(EVENT_ACTIONS),
  TO_GOAL,
  VARIATION,
  ...Object.values(ADHERENCE),
];

/** A time in tenths as a segment: 1–9 tenths, "um segundo." or "mais de um segundo.". */
export function tenthsAmount(tenths: number): string {
  const size = Math.max(1, Math.abs(Math.round(tenths)));
  return size > 10 ? OVER_ONE_SECOND : size === 10 ? ONE_SECOND : tenthsSegment(size);
}

export const SEGMENTS: readonly RadioEntry[] = [
  ...RACE_SECTOR_GAINS.map((text) => ({ text })),
  ...[RACE_BEST_FINAL_LAP, RACE_BEST_LAP_NOW, RACE_BEST_LAP_PREFIX].map((text) => ({ text })),
  ...Array.from({ length: MAX_RECORDED_LAP_NUMBER }, (_, i) => ({
    text: lapNumberSegment(i + 1),
    say: `${ptNumber(i + 1)}.`,
  })),
  ...Array.from({ length: MAX_SPOKEN_NUMBER - MAX_RECORDED_LAP_NUMBER }, (_, i) => ({
    text: numberSegment(MAX_RECORDED_LAP_NUMBER + i + 1),
    say: `${ptNumber(MAX_RECORDED_LAP_NUMBER + i + 1)}.`,
  })),
  ...BRAKE_PERCENTAGES.map((percent) => ({ text: brakePercentSegment(percent) })),
  ...BRAKE_MARKS.map((meters) => ({ text: brakeDistanceSegment(meters) })),
  ...Array.from({ length: MAX_CORNER }, (_, i) => ({
    text: cornerSegment(i + 1),
    say: `Na curva ${ptNumber(i + 1)}`,
  })),
  ...Array.from({ length: MAX_CORNER }, (_, i) => ({
    text: attentionCornerSegment(i + 1),
    say: `Atenção na curva ${ptNumber(i + 1)}`,
  })),
  ...Array.from({ length: MAX_RADIO_POSITION }, (_, i) => ({
    text: positionSegment(i + 1),
    say: `Pê ${ptNumber(i + 1)}.`,
  })),
  ...Array.from({ length: MAX_CORNER }, (_, i) => ({
    text: fromCornerSegment(i + 1),
    say: `da curva ${ptNumber(i + 1)}`,
  })),
  ...Array.from({ length: MAX_CORNER }, (_, i) => ({
    text: toCornerSegment(i + 1),
    say: `até a curva ${ptNumber(i + 1)}.`,
  })),
  ...GEARS.map((_, i) => ({ text: gearSegment(i + 1) })),
  ...Array.from({ length: MAX_TENTHS }, (_, i) => ({ text: tenthsSegment(i + 1) })),
  { text: ONE_SECOND },
  { text: OVER_ONE_SECOND },
  { text: IMPROVED },
  { text: LOST },
];

/**
 * Lap-time result in tenths, assembled from segments: +2 → "Melhorou · dois décimos.",
 * -12 → "Perdeu · mais de um segundo.". Returns the recorded phrase for 0.
 */
export function lapDeltaUtterance(gainedTenths: number): RadioUtterance {
  const tenths = Math.round(gainedTenths);
  if (tenths === 0) return SAME_TIME;
  return [tenths > 0 ? IMPROVED : LOST, tenthsAmount(tenths)];
}

// ---- Catalog ----------------------------------------------------------------------------------

/** Preview played by "Testar voz": the same text for every voice. */
export const RADIO_PREVIEW_KEY = 'preview';
export const RADIO_PREVIEW_TEXT =
  'Tô no rádio. Na curva quatro, segura a terceira. Boa saída. Você ganhou dois décimos.';

/** Short call played when the radio is enabled. */
export const RADIO_HELLO = 'Rádio pronto.';
export const RADIO_OPEN = '@radio/open';
export const RADIO_CLOSE = '@radio/close';

/** Prefer the complete take. Frame a composed sentence once, across both playback engines. */
export function playbackKeys(
  catalog: Readonly<Record<string, readonly number[]>>,
  utterance: RadioUtterance,
): readonly string[] {
  const keys = utteranceKeys(utterance);
  if (!keys.length || !catalog[RADIO_OPEN]) return keys;
  const take = JSON.stringify(keys);
  return catalog[take] ? [take] : [RADIO_OPEN, ...keys, RADIO_CLOSE];
}

export const RADIO_ATTACK_MS = 35;

export const RADIO_PHRASES: readonly string[] = [
  ...LIVE_CALL_PHRASES,
  ...ALERT_PHRASES,
  ...COACHING_PHRASES,
  ...Object.values(LESSON_LINES),
];

/** Everything every voice must ship, deduplicated, in a stable order. */
export const RADIO_CATALOG: readonly RadioEntry[] = (() => {
  const entries: RadioEntry[] = [
    { text: RADIO_PREVIEW_KEY, say: RADIO_PREVIEW_TEXT },
    ...[RADIO_HELLO, ...RADIO_PHRASES].map((text) => {
      if (PT_BR_LINES[text]) return { text, say: PT_BR_LINES[text] };
      if (LIVE_CALL_PHRASES.includes(text) && text.includes(' em ')) {
        return { text, say: text.replace(/\.$/, ' metros.') };
      }
      return { text };
    }),
    ...SEGMENTS,
  ];
  const seen = new Set<string>();
  return entries.filter((entry) => !seen.has(entry.text) && seen.add(entry.text));
})();

/** Keys of an utterance, in playback order. */
export const utteranceKeys = (utterance: RadioUtterance): readonly string[] =>
  typeof utterance === 'string' ? [utterance] : utterance;
